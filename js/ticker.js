// Runs in a worker, because page timers slow to once a second in a background tab.
let id = 0;
onmessage = ({ data }) => { clearInterval(id); if (data) id = setInterval(() => postMessage(0), 25); };
