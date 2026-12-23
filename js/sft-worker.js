// Runs the SFT model in the background so the page stays responsive.
importScripts('sft-model.js');
self.onmessage = function (e) {
  try {
    var r = self.SFTModel.run(e.data);
    self.postMessage({ ok: true, result: r });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message || err) });
  }
};
