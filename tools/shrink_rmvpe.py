"""Shrink the RMVPE voice melody model from 186 MB to 16 MB for the browser.

    pip install onnx numpy
    curl -LO https://huggingface.co/Scicom-intl/rmvpe-onnx/resolve/main/rmvpe.onnx
    python tools/shrink_rmvpe.py rmvpe.onnx models/rmvpe-small.onnx

Three things are done. The residual blocks at the bottom of the network are taken out: 15 of the 16 in the middle and 3 of the
4 in the first upward step add almost nothing to what passes them. Large weights are stored in 8 bits, scaled channel by channel. The part
that turns sound into mel bands is cut off, because lib/film.js does that.
"""
import re
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper

source, target = sys.argv[1:3]
model = onnx.load(source)
graph = model.graph
DROP = {("intermediate", layer, block) for layer in range(4) for block in range(4)} - {("intermediate", 0, 0)} | {("decoder", 0, block) for block in (1, 2, 3)}

passed = {}
for node in list(graph.node):  # a block's sum is replaced by what went into the block
    m = re.match(r"/net/unet/(intermediate|decoder)/layers\.(\d+)/conv2?\.(\d+)/Add$", node.name)
    if m and (m[1], int(m[2]), int(m[3])) in DROP:
        (skip,) = [i for i in node.input if not i.startswith(node.name[:-3] + "conv")]
        passed[node.output[0]] = skip
        graph.node.remove(node)
assert len(passed) == len(DROP)
START, END = "/Pad_1_output_0", "/net/fc/fc.3/Sigmoid_output_0"
names = {START: "mel", END: "salience", "salience": "trimmed"}


def name(x):
    while x in passed:
        x = passed[x]
    return names.get(x, x)


for node in graph.node:
    node.input[:] = [name(i) for i in node.input]
    node.output[:] = [names.get(i, i) for i in node.output]

used, kept = {"salience"}, []
for node in reversed(graph.node):
    if "mel" not in node.output and any(o in used for o in node.output):
        kept.insert(0, node)
        used.update(node.input)
weights = {w.name: w for w in graph.initializer if w.name in used}
nodes, stored = [], []
for node in kept:
    a = numpy_helper.to_array(weights[node.input[0]]) if node.op_type == "Cast" and node.input[0] in weights else None
    if a is None or a.dtype != np.float16 or a.size < 1500:
        nodes.append(node)
        continue
    w = node.input[0]
    del weights[w]
    a = a.astype(np.float32)
    axis = 1 if a.ndim == 3 or ("decoder" in w and "conv1.0" in w) else 0  # recurrent weights, and convolutions that go up
    shape = [1] * a.ndim
    shape[axis] = -1
    scale = np.maximum(np.abs(a).max(axis=tuple(i for i in range(a.ndim) if i != axis)), 1e-9) / 127
    small = np.clip(np.rint(a / scale.reshape(shape)), -127, 127).astype(np.int8)
    stored += [numpy_helper.from_array(small, w + "_q"), numpy_helper.from_array(scale.astype(np.float32), w + "_s"), numpy_helper.from_array(np.zeros(len(scale), np.int8), w + "_z")]
    nodes.append(helper.make_node("DequantizeLinear", [w + "_q", w + "_s", w + "_z"], list(node.output), axis=axis))
small = helper.make_model(
    helper.make_graph(nodes, "rmvpe-small", [helper.make_tensor_value_info("mel", 1, [1, 128, "steps"])], [helper.make_tensor_value_info("salience", 1, [1, "steps", 360])], [*weights.values(), *stored]),
    opset_imports=model.opset_import, ir_version=model.ir_version)
onnx.checker.check_model(small)
onnx.save(small, target)
print(f"{small.ByteSize() / 1e6:.1f} MB")
