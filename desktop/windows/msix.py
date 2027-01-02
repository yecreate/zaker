#!/usr/bin/env python3
"""Makes the package for the Microsoft Store.

    msix.py zaker.exe Zaker.msix [--name NAME --publisher PUBLISHER --publisher-name NAME] [--tools FOLDER]

The names come from Partner Center > Zaker > Product identity. The Store signs the package itself, so it isn't
signed here, and Windows won't install it by double-clicking. Needs makeappx and makepri from the Windows SDK.
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import tempfile
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))


def version():
    """Four numbers. The Store wants the first to be 1 or more and the last to be 0, so 0.4.2 becomes 1.4.2.0."""
    with open(os.path.join(HERE, '../app/Cargo.toml'), encoding='utf-8') as file:
        text = next(line.split('"')[1] for line in file if line.startswith('version'))
    major, minor, patch = text.split('-')[0].split('.')
    return f'{int(major) + 1}.{minor}.{patch}.0'


def newest_tools():
    found = glob.glob(r'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\makeappx.exe')
    if not found:
        raise SystemExit('The Windows SDK is missing.')
    return os.path.dirname(max(found, key=lambda path: [int(part) for part in path.split('\\')[-3].split('.')]))


def main():
    words = argparse.ArgumentParser()
    words.add_argument('program')
    words.add_argument('package')
    words.add_argument('--name', default='JoeLabs.Zaker')
    words.add_argument('--publisher', default='CN=JoeLabs')
    words.add_argument('--publisher-name', default='JoeLabs')
    words.add_argument('--title', default='Zaker')
    words.add_argument('--tools')
    words.add_argument('--runner', default='[]', help='JSON list of words before each tool, to run it on another system')
    asked = words.parse_args()
    tools, before = asked.tools or newest_tools(), json.loads(asked.runner)

    with tempfile.TemporaryDirectory() as folder:
        content = os.path.join(folder, 'content')
        os.mkdir(content)
        shutil.copy(asked.program, os.path.join(content, 'zaker.exe'))
        loader = os.path.join(os.path.dirname(os.path.abspath(asked.program)), 'WebView2Loader.dll')
        if os.path.exists(loader):  # only when it was built with MinGW
            shutil.copy(loader, content)
        shutil.copytree(os.path.join(HERE, 'images'), os.path.join(content, 'images'))
        with open(os.path.join(HERE, 'AppxManifest.xml'), encoding='utf-8') as file:
            manifest = file.read().split('-->', 1)
        quoted = lambda text: escape(text, {'"': '&quot;'})
        manifest = manifest[0].split('<!--')[0] + manifest[1].lstrip()
        for key, value in {
            'name': asked.name, 'publisher': asked.publisher, 'publisher_name': asked.publisher_name,
            'title': asked.title, 'version': version(),
        }.items():
            manifest = manifest.replace(f'{{{key}}}', quoted(value))
        with open(os.path.join(content, 'AppxManifest.xml'), 'w', encoding='utf-8') as file:
            file.write(manifest)

        def run(tool, *about):
            subprocess.run([*before, os.path.join(tools, tool), *about], check=True, cwd=folder)

        # The list of pictures, so Windows takes the right size.
        run('makepri.exe', 'createconfig', '/cf', 'pictures.xml', '/dq', 'en-US', '/o')
        run('makepri.exe', 'new', '/pr', 'content', '/cf', 'pictures.xml', '/of', 'resources.pri', '/o')
        shutil.move(os.path.join(folder, 'resources.pri'), content)
        run('makeappx.exe', 'pack', '/d', 'content', '/p', 'zaker.msix', '/o')
        shutil.move(os.path.join(folder, 'zaker.msix'), asked.package)
    print(f'{asked.package}: {asked.name} {version()}')


main()
