"""从已核对的公开 N5、N4 文本制作可单独缓存的微软音频。需 mutagen，联网时另需 edge-tts。"""
import argparse
import asyncio
from hashlib import sha256
import json
from pathlib import Path

from mutagen.mp3 import MP3
from mobile_audio import PROFILE, generate

ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / "frontend/src/features/mobile"
PUBLIC = ROOT / "frontend/public/n54"


def corpus():
    """只允许词表中的假名和经过核对的例句，按实际所属级别分包。"""
    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))

    examples = read(MOBILE / "foundation-examples.json")["examples"]
    checked = read(ROOT / "data/foundation/n54-readings.json")
    entries = {}
    for word in read(MOBILE / "foundation.json"):
        mask = sum(1 << g for g in word["groups"] if g in (0, 1))
        if not mask:
            continue
        example = examples[word["sourceId"]]
        sentence = example["ja"]
        row = checked[sentence]
        if not row["kana"] or row["kana"] != example.get("kana"):
            raise ValueError("未核对读音：" + sentence)
        for text, spoken in ((word["reading"], word["reading"]),
                             (sentence, row.get("voice", sentence))):
            previous, groups = entries.get(text, (spoken, 0))
            if not text or previous != spoken:
                raise ValueError("同一文本读音冲突：" + text)
            entries[text] = (spoken, groups | mask)
    return entries


def fingerprint(text):
    return sha256((PROFILE + "\n" + text).encode()).hexdigest()


def build(cache, online):
    """单个分块按字节长度切分，浏览器校验整个分块后才读取单段 MP3。"""
    entries = corpus()
    missing = {fingerprint(t): t for t, _ in entries.values()
               if not (cache / (fingerprint(t) + ".mp3")).is_file()}
    if missing and online:
        asyncio.run(generate(missing, cache))
    elif missing:
        raise ValueError(f"仍缺 {len(missing)} 个音频，请先生成")
    blocks = []
    PUBLIC.mkdir(exist_ok=True)
    for mask in (1, 2, 3):
        texts = [t for t, (_, group) in entries.items() if group == mask]
        for start in range(0, len(texts), 24):
            data = bytearray()
            clips = {}
            for text in texts[start:start + 24]:
                path = cache / (fingerprint(entries[text][0]) + ".mp3")
                if not 0.15 < MP3(path).info.length < 40:
                    raise ValueError("音频时长异常：" + text)
                content = path.read_bytes()
                clips[text] = len(content)
                data.extend(content)
            digest = sha256(data).hexdigest()
            (PUBLIC / (digest + ".bin")).write_bytes(data)
            blocks.append(dict(mask=mask, hash=digest, clips=clips))
    manifest = MOBILE / "foundation-audio.json"
    manifest.write_text(json.dumps(blocks, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(entries)} clips, {len(blocks)} blocks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--generate", action="store_true", help="经微软语音服务联网生成缺少的公开音频")
    args = parser.parse_args()
    build(args.cache, args.generate)
