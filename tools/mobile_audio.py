"""将新版日语朗读清单打成手机可导入的 ZIP。默认离线，仅 --generate 允许联网。"""
import argparse
import asyncio
from hashlib import sha256
import json
from pathlib import Path
import sys
import zipfile

VOICE = "ja-JP-NanamiNeural"
PROFILE = VOICE + "-v1"


def read_plan(path):
    """按原始文本独立计算文件名，不信任导入清单提供的路径或声音。"""
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if (data.get("schema"), data.get("profile"), data.get("voice")) != (
        "jp-audio-plan-1", PROFILE, VOICE
    ):
        raise ValueError("仅支持新版导出的 Nanami 日语音频清单")
    tasks = {}
    for clip in data["clips"]:
        text = clip["text"].strip()
        key = sha256((PROFILE + "\n" + text).encode()).hexdigest()
        if not text or len(text) > 4000 or key != clip["id"]:
            raise ValueError("朗读文本与指纹不符，请重新导出")
        tasks[key] = text
    if not tasks:
        raise ValueError("清单中没有可朗读内容")
    return tasks


def valid(path):
    """排除截断的占位文件及错误响应。"""
    if not path.is_file() or not 1000 <= path.stat().st_size <= 4 * 1024 * 1024:
        return False
    with path.open("rb") as stream:
        head = stream.read(3)
    return head == b"ID3" or (head[0] == 255 and head[1] & 224 == 224)


async def generate(missing, cache):
    """仅发送缺失的日语朗读文本，不读取个人学习记录，不自动重复失败请求。"""
    import edge_tts

    cache.mkdir(parents=True, exist_ok=True)
    for key, text in missing.items():
        tmp = cache / (key + ".part")
        try:
            await asyncio.wait_for(edge_tts.Communicate(text, VOICE).save(str(tmp)), timeout=60)
            if not valid(tmp):
                raise ValueError("invalid MP3")
            tmp.replace(cache / (key + ".mp3"))
        except Exception as exc:
            print(key, type(exc).__name__, file=sys.stderr)
            raise RuntimeError("生成中断，已完成音频保留，检查网络后可续跑") from None


def pack(files, output):
    """单包最多 1000 段或约 24 MiB，清单只包含指纹，不含个人资料。"""
    output.mkdir(parents=True, exist_ok=True)
    batch = []
    size = 0

    def flush():
        name = sha256("".join(c["id"] + c["sha256"] for c in batch).encode()).hexdigest()[:16]
        dest = output / ("nanami-" + name + ".zip")
        tmp = dest.with_suffix(".part")
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_STORED) as archive:
            for c in batch:
                archive.write(files[c["id"]], c["id"] + ".mp3")
            archive.writestr("manifest.json", json.dumps({
                "schema": "jp-audio-pack-1", "profile": PROFILE, "clips": batch
            }))
        tmp.replace(dest)
        print(dest, len(batch))

    for key, path in files.items():
        data = path.read_bytes()
        if batch and (len(batch) >= 1000 or size + len(data) > 24 * 1024 * 1024):
            flush()
            batch, size = [], 0
        batch.append({"id": key, "bytes": len(data), "sha256": sha256(data).hexdigest()})
        size += len(data)
    if batch:
        flush()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("--reuse", type=Path, action="append", default=[])
    parser.add_argument("--output", type=Path, default=Path(".cache/mobile-audio"))
    parser.add_argument("--generate", action="store_true", help="联网向微软发送缺失的日语文本")
    args = parser.parse_args()
    tasks = read_plan(args.plan)
    cache = args.output / "mp3"
    files = {}
    for key in tasks:
        for folder in [cache, *args.reuse]:
            path = folder / (key + ".mp3")
            if valid(path):
                files[key] = path
                break
    missing = {k: v for k, v in tasks.items() if k not in files}
    print(f"total={len(tasks)} reused={len(files)} missing={len(missing)}")
    if missing and args.generate:
        asyncio.run(generate(missing, cache))
        files.update({k: cache / (k + ".mp3") for k in missing})
    pack(files, args.output)
    if len(files) != len(tasks):
        print("仅打包已有文件。确认可联网生成后加 --generate 续跑。", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
