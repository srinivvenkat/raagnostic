"""Convert the Carnatic FTA-Net melody model to a half-precision ONNX file for the browser.

    pip install tensorflow tf_keras tf2onnx onnxruntime
    git clone https://github.com/MTG/compIAM
    python tools/convert_ftanet.py FTANetCarnatic-vocals.zip compIAM models/ftanet-carnatic.onnx

The weights (CC BY 4.0) are at https://zenodo.org/records/13981708. compIAM (AGPL-3.0) is used here only to rebuild
the network around them; none of its code is part of the app.
"""
import os
import sys
import tempfile
import zipfile

os.environ["TF_USE_LEGACY_KERAS"] = "1"
import numpy as np
import onnx
import onnxruntime as ort
import tensorflow as tf
import tf2onnx
from onnx import helper, numpy_helper

source, compiam, target = sys.argv[1:4]
# Only the network's definition is needed. Importing the package would also need Essentia and PyTorch.
code = open(os.path.join(compiam, "compiam/melody/pitch_extraction/ftanet_carnatic/__init__.py")).read()
code = code[code.index("class FTANetCarnatic"):]
space = {"tf": tf}
exec(code[:code.index("    def load_model")], space)
with tempfile.TemporaryDirectory() as folder:
    zipfile.ZipFile(source).extractall(folder)
    net = object.__new__(space["FTANetCarnatic"])._build_model()
    net.load_weights(os.path.join(folder, "carnatic", "carnatic")).expect_partial()
    model, _ = tf2onnx.convert.from_keras(net, input_signature=(tf.TensorSpec((1, 320, 128, 3), tf.float32, name="x"),), opset=17)
full = model.SerializeToString()

graph, casts, weights = model.graph, [], list(model.graph.initializer)
del graph.initializer[:]
for w in weights:  # large weights are stored in half precision and widened when the model loads
    a = numpy_helper.to_array(w)
    if a.dtype == np.float32 and a.size > 1000:
        graph.initializer.append(numpy_helper.from_array(a.astype(np.float16), w.name + "_h"))
        casts.append(helper.make_node("Cast", [w.name + "_h"], [w.name], to=1))
    else:
        graph.initializer.append(w)
nodes = list(graph.node)
del graph.node[:]
graph.node.extend(casts + nodes)
onnx.checker.check_model(model)
onnx.save(model, target)

x = np.random.rand(1, 320, 128, 3).astype("f4")
a, b = (ort.InferenceSession(m).run(None, {graph.input[0].name: x})[0] for m in (full, target))
print(f"{os.path.getsize(target) / 1e6:.1f} MB, largest change in any output {abs(a - b).max():.1e}, input {graph.input[0].name}, output {graph.output[0].name}")
