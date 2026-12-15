"""Package public site files."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_FILES = (
    'index.html', 'logo.png', 'favicon.ico', 'apple-icon.png', 'icon-192.png', 'icon-512.png',
    'preview/index.html',
    'preview/pharmacy/index.html', 'preview/pharmacy/styles.css', 'preview/pharmacy/contact.js',
    'assets/ga.js', 'assets/meta-pixel-config.js', 'assets/meta-pixel.js', 'assets/blog-entry.js',
    'assets/home.css', 'assets/home.js', 'team/index.html', 'assets/team.css', 'assets/home/team-banner-1600.webp', 'assets/home/team-banner-768.webp', 'assets/home/sinchon-map.webp', 'assets/back-nav.js', 'assets/back-nav.css',
    'assets/home/office.jpg', 'assets/home/team-jeongmin.jpg',
    'assets/home/team-kyungmin.png', 'assets/home/team-kyungho.png',
    'assets/home/london-1440.webp', 'assets/home/london-768.webp',
    'assets/home/uk-architecture.jpg', 'assets/home/study-library.webp',
    'assets/home/london-river.webp', 'assets/home/photo-sources.json',
    'assets/home/campus-sunset-1440.webp', 'assets/home/campus-sunset-768.webp',
    'assets/home/ucl-portico-1440.webp', 'assets/home/ucl-portico-768.webp',
    'assets/home/towerbridge-1440.webp', 'assets/home/towerbridge-768.webp',
    'assets/home/manchester.webp', 'assets/home/ucl.webp',
    'assets/home/city-square.webp', 'assets/home/lab.webp',
    'hello-uk/index.html', 'hello-uk/og.png',
    'study-path/index.html', 'study-path/og.png', 'assets/diagnosis-inquiry.css',
    'seminar-2027/index.html', 'seminar-2027/styles.css', 'seminar-2027/source.json',
    'docs/PHARMACY_LANDING.md', 'docs/META_PIXEL.md', 'docs/SEMINAR_2027.md',
    *(str(p.relative_to(ROOT)) for p in sorted((ROOT / 'seminar-2027/images').iterdir())
      if p.is_file() and p.suffix.lower() in ('.png', '.gif', '.jpg')),
)


def package(output):
    output.mkdir(parents=True, exist_ok=True)
    instructions = '''영국유학센터 신촌점 — 공개 파일 묶음

ZIP의 index.html은 웹 서버용이며, 파일 더블 클릭으로는 스타일·메뉴가 연결되지 않습니다.
홈페이지는 https://uksinchon.com/ 에서 확인합니다.
메인 배포는 저장소의 Pages Functions·CMS와 함께 진행합니다. 이 ZIP만으로 CMS가 배포되지는 않습니다.
영국 약대 안내·상담: https://uksinchon.com/uk-pharmacy/ (옛 주소 /pharmacy/는 자동 이동)
광고 주소 예시: https://uksinchon.com/uk-pharmacy/?utm_source=studygroup&utm_medium=paid_social&utm_campaign=pharmacy_foundation&utm_content=showreel
운영 안내: docs/PHARMACY_LANDING.md, docs/UK_PHARMACY_HUB.md
'''
    archive = output / '영국유학센터_신촌점_약대페이지_수정본.zip'
    with ZipFile(archive, 'w', ZIP_DEFLATED) as z:
        for file in PUBLIC_FILES:
            z.write(ROOT / file, file)
        z.writestr('먼저읽어주세요.txt', instructions)
    with ZipFile(archive) as z:
        assert z.testzip() is None
        assert len(z.namelist()) == len(PUBLIC_FILES) + 1
    return {'archive': str(archive),
            'archive_sha256': hashlib.sha256(archive.read_bytes()).hexdigest()}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(package(args.output.resolve()), ensure_ascii=False, indent=2))
