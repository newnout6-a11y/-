"""Prepare the local engine and landscape samples with PyAV, NumPy and SciPy.

The CC0 recordings are sources for a game mix, not recordings of the cars
pictured in the garage. Only excerpts and their credits ship with the game.
"""
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

import av
import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "output/reboot/temp/recordings"
OUT = ROOT / "src/tokyo/media/sound"
RATE = 24000
# author, recording number, file id, sha256. For the park we only use
# the first 55 seconds of each long WAV, verified before trimming.
ORIGINALS = {
    "six": ("vumseplutten1709", 323049, 3406193, "b55cef2019a2418806a72356079e05722800baa2d743700fe67d1988191ce918"),
    "four2": ("NHumphrey", 200973, 3430035, "fb263a63c0b2a41c8b0de646e552dc4f7dd405183981909551a4a76a16343f81"),
    "idle": ("myeclecticself", 585215, 1252192, "75ab505240f8449f348310c33d208f2077949ab87589059841034edc280d3d3e"),
    "impala": ("YannSauvin", 779211, 6921828, "317ef0e83eb1eece67126827c03c3698cd2eaf2d132befe4e61a2db24e01633e"),
    "v8": ("FFKoenigsegg20012017", 339703, 6037438, "8117ef7f277700bae7e4691c97570b0bab6f25baaec7ccb838642dd04010479b"),
    "tyre": ("egomassive / RutgerMuller", 536769, 1415754, "cec73d7ff9f9f08a76a34f18215a3cdff32e6404306338eea72feecc4e08a4b4"),
    "river": ("Thimras", 0, "river", "0671024888931e98be9b94ef001c07a0f4d0a8a25808e7db4684070839879c42"),
    "grove": ("Thimras", 0, "birds", "c757e923efcd20e024eea0a4b2e4442c34be334208f3c58dd6fc16f424a7f40a"),
}


def source(name):
    author, key, file, expected = ORIGINALS[name]
    if key:
        url = f"https://cdn.freesound.org/previews/{key//1000}/{key}_{file}-hq.mp3"
        page = f"https://freesound.org/people/{author.split()[0]}/sounds/{key}/"
        size = 16_777_216
    else:
        url = f"https://opengameart.org/sites/default/files/park_ambience_{file}.wav"
        page = "https://opengameart.org/content/park-ambiences"
        size = 10_600_000
    path = CACHE / (name + Path(url).suffix)
    if not path.exists():
        headers = {} if key else {"Range": f"bytes=0-{size-1}"}
        with urlopen(Request(url, headers=headers), timeout=90) as r:
            data = r.read(size)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError("Changed download for " + name)
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError("Check the local recording " + name)
    with av.open(str(path)) as c:
        resample = av.AudioResampler(format="fltp", layout="mono", rate=RATE)
        mono = np.hstack([out.to_ndarray()[0] for frame in c.decode(audio=0)
                          for out in resample.resample(frame)])
    return mono, author + " · " + page


def loop(name, x, start, seconds, low, high, blend):
    # Remove changing RPM from the short section of the acceleration take.
    # The game reintroduces the pitch change from actual engine speed.
    x = x[round(start*RATE):round((start+seconds+blend+.15)*RATE)]
    if name == "v8":
        phase = np.cumsum(np.linspace(.945, 1.055, len(x)))
        x = np.interp(np.arange(len(x)), phase, x)
    band = signal.butter(3, [low, high], fs=RATE, btype="bandpass", output="sos")
    x = signal.sosfiltfilt(band, x)
    n = round(blend*RATE)
    # Phase-align the tail to the beginning where the engine tone is strong.
    end = round(seconds*RATE)
    candidates = x[end:end+n+round(.06*RATE)]
    match = signal.correlate(candidates, x[:n], mode="valid", method="fft")
    end += np.argmax(match)
    tail = x[end:end+n]
    k = np.sin(np.linspace(0, np.pi*.5, n))**2
    x[:n] = (1-k)*tail + k*x[:n]
    x = x[:end]
    x = .82*np.tanh(x*.24/np.sqrt(np.mean(x**2)))
    return x


def encode(data):
    with av.open(str(OUT / "hakone.mp3"), "w") as c:
        stream = c.add_stream("libmp3lame", rate=RATE)
        stream.layout = "mono"
        stream.bit_rate = 80000
        for i in range(0, len(data), 576):
            f = av.AudioFrame.from_ndarray(data[None, i:i+576].astype(np.float32), format="fltp", layout="mono")
            f.sample_rate = RATE
            for packet in stream.encode(f):
                c.mux(packet)
        for packet in stream.encode(None):
            c.mux(packet)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    samples, credits, buffers = {}, [], []
    pos, margin = 0, round(.2*RATE)
    for name, args in {
        "six": (83, 3.82, 35, 3500, .55),
        "four2": (18, 3.41, 34, 3300, .59),
        "idle": (4.94, 2.19, 41, 4500, .42),
        "impala": (53, 3.8, 54, 4100, .56),
        "v8": (10.27, 2.28, 98, 7400, .34),
        "tyre": (.31, .62, 550, 6400, .16),
        "river": (10.74, 10.12, 135, 7100, 2.1),
        "grove": (21, 24.7, 220, 8500, 3.8),
    }.items():
        raw, credit = source(name)
        if credit not in credits:
            credits.append(credit)
        x = loop(name, raw, *args)
        # Cyclic handles keep MP3 frame padding away from the loop boundary.
        buffers += [x[-margin:], x, x[:margin]]
        samples[name] = [int(pos+margin), int(len(x))]
        print(name, samples[name], "seconds", round(len(x)/RATE, 3))
        pos += len(x)+2*margin
    encode(np.concatenate(buffers))
    meta = {"rate": RATE, "loops": samples, "credits": credits}
    (OUT / "recordings.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")


if __name__ == "__main__":
    main()
