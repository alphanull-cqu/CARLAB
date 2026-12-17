// Separate from driver.js. Never evaluates supplied Python or opens a student's program.
importScripts('./python/pyodide.js')
onmessage = async ({ data }) => {
  try {
    const runtime = await loadPyodide({ indexURL: new URL('./python/', location.href).href })
    await runtime.loadPackage(['numpy', 'opencv-python'], { messageCallback: () => {} })
    runtime.FS.writeFile('signnet.py', await (await fetch('./signnet.py')).text())
    if (data.weights) {
      runtime.FS.writeFile('signs.json', data.weights)
      runtime.FS.writeFile('frame.png', data.frame)
      const result = runtime.runPython(
        "import json,cv2,signnet\njson.dumps(signnet.SignNet().predict(cv2.imread('frame.png')))",
      )
      postMessage({ result })
      return
    }
    runtime.FS.writeFile('frames.zip', data)
    const model = runtime.runPython(
      "import json, signnet\njson.dumps(signnet.train('frames.zip'),separators=(',',':'))",
    )
    postMessage({ model })
  } catch (err) {
    postMessage({ error: String(err) })
  }
}
