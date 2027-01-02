#!/usr/bin/env python3
"""Tries the app on a real Windows desktop, with pretend windows, a pretend mouse and pretend keys.

    on_windows.py PROGRAM

PROGRAM is built with --features measure. It moves the mouse and types, so it is meant for a computer
nobody is using, such as the ones of GitHub. windows.py does the same on Linux.
"""
import ctypes
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
from ctypes import wintypes

PROGRAM = os.path.abspath(sys.argv[1])
FOLDER = tempfile.mkdtemp(prefix='zaker-')
PORT = 47123
LEFT, ABOVE, BELOW, FLOOR = 40, 16, 54, 15  # as in app/src/places.rs
WIDTH, HEIGHT = 299, 260
STRIP, OPEN_HEIGHT = 32, 408  # the notes under him, and his window while they are open

user = ctypes.WinDLL('user32', use_last_error=True)
user.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
user.SetProcessDpiAwarenessContext(-4)  # count in the same pixels as the app
dwm = ctypes.WinDLL('dwmapi')
for function in ('FindWindowW', 'GetForegroundWindow'):
    getattr(user, function).restype = wintypes.HWND
user.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
for function in ('IsIconic', 'IsWindowVisible', 'SetForegroundWindow'):
    getattr(user, function).argtypes = [wintypes.HWND]
user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, *[ctypes.c_int] * 4, wintypes.UINT]
user.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
dwm.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
SCALE = user.GetDpiForSystem() / 96
LEFT_BUTTON, RIGHT_BUTTON = (2, 4), (8, 16)
RESTORE, MAXIMISE = 9, 3


def big(pixels):
    return round(pixels * SCALE)


def mouse(x, y):
    user.SetCursorPos(int(x), int(y))


def button(down, which=LEFT_BUTTON):
    user.mouse_event(which[0 if down else 1], 0, 0, 0, 0)


def key(down):
    user.keybd_event(0x41, 0, 0 if down else 2, 0)


def ask(do, **about):
    with socket.create_connection(('127.0.0.1', PORT), 20) as line:
        line.sendall((json.dumps({'do': do, **about}) + '\n').encode())
        return json.loads(line.makefile().readline())


def start(saved=None):
    if saved:
        with open(f'{FOLDER}/zaker.json', 'w', encoding='utf-8') as file:
            json.dump(saved, file)
    app = subprocess.Popen([PROGRAM, '--socket', str(PORT), '--data', FOLDER], stdout=subprocess.PIPE, text=True)
    assert 'ready' in app.stdout.readline()
    time.sleep(1)
    return app


PRETEND = '''
import ctypes, sys, tkinter
ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
window = tkinter.Tk()
window.title(sys.argv[1])
window.geometry("700x260+150+380")
window.bind("<Button-1>", lambda event: print("clicked", flush=True))
window.bind("<Key>", lambda event: print("typed", flush=True))
def full(event=None):
    window.attributes("-fullscreen", not window.attributes("-fullscreen"))
window.bind("<F11>", full)
window.lift()
window.focus_force()
window.mainloop()
'''
OPEN = []


def pretend(title):
    """A window of a program with its own name, because that is what the rules go by."""
    home = os.path.dirname(sys.executable)
    program = os.path.join(home, f'zaker-test-{title.lower()}.exe')
    shutil.copy(sys.executable, program)
    said = open(f'{FOLDER}/{title}.txt', 'w+', encoding='utf-8')
    process = subprocess.Popen([program, '-c', PRETEND, title], stdout=said)
    OPEN.append((process, program))
    until(lambda: find(title), f'{title} opens', 15)
    front(title)
    return said.name


def find(title):
    return user.FindWindowW(None, title)


def outline(title):
    """The window as it is seen: left, top, width and height."""
    rect = wintypes.RECT()
    dwm.DwmGetWindowAttribute(find(title), 9, ctypes.byref(rect), ctypes.sizeof(rect))
    return rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top


def front(title):
    """Windows only lets the program that was used last do this, and a key counts as using it."""
    user.keybd_event(0x12, 0, 0, 0)
    user.SetForegroundWindow(find(title))
    user.keybd_event(0x12, 0, 2, 0)
    user.keybd_event(0x1B, 0, 0, 0)  # Esc, because Alt alone opens the menu of a window, which takes the next key
    user.keybd_event(0x1B, 0, 2, 0)
    time.sleep(0.2)


def move(title, x, y):
    user.SetWindowPos(find(title), None, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010)


def clicks(name):
    with open(name, encoding='utf-8') as file:
        return file.read().count('clicked')


def tom():
    return ask('where')['box'][:2]


def visible():
    return bool(user.IsWindowVisible(find('Tom')))


def until(check, what, seconds=8):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return print(f'ok    {what}', flush=True)
        time.sleep(0.1)
    picture()
    raise SystemExit(f'WRONG {what}: {ask("where") if find("Tom") else "Tom is gone"}')


def sits_on(title):
    x, y, width, _ = outline(title)
    left, top = tom()
    return abs(top + big(HEIGHT - BELOW - FLOOR + STRIP) - y) <= 2 and x <= left + big(LEFT + 101) <= x + width


def picture():
    if path := os.environ.get('PICTURE'):
        subprocess.run(['powershell', '-NoProfile', '-Command', f'''
            Add-Type -AssemblyName System.Windows.Forms, System.Drawing
            $screen = [Windows.Forms.Screen]::PrimaryScreen.Bounds
            $image = New-Object Drawing.Bitmap $screen.Width, $screen.Height
            [Drawing.Graphics]::FromImage($image).CopyFromScreen(0, 0, 0, 0, $image.Size)
            $image.Save('{path}')'''], check=False)


class Browser:
    """Does what a browser does for the extension: starts zaker-browser, and puts the length before each message."""

    def __init__(self):
        self.bridge = subprocess.Popen([os.path.join(os.path.dirname(PROGRAM), 'zaker-browser.exe')],
                                       stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.heard = []
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        while size := self.bridge.stdout.read(4):
            self.heard.append(json.loads(self.bridge.stdout.read(struct.unpack('=I', size)[0])))

    def say(self, **message):
        words = json.dumps(message).encode()
        self.bridge.stdin.write(struct.pack('=I', len(words)) + words)
        self.bridge.stdin.flush()

    def leave(self):
        self.bridge.stdin.close()
        self.bridge.wait(10)


def main():
    notes = pretend('Notes')
    app = start({
        'zaker:rules': json.dumps({'version': 1, 'data': {'mode': 'default', 'blocked': ['app:zaker-test-game'], 'allowed': []}}),
    })
    front('Notes')
    until(lambda: sits_on('Notes'), 'he sits on the window in front')
    move('Notes', 220, 430)
    until(lambda: sits_on('Notes'), 'he follows when it moves')
    picture()

    user.ShowWindow(find('Notes'), MAXIMISE)
    until(lambda: not sits_on('Notes') and visible(), 'he sits in the corner of a maximised window')
    user.ShowWindow(find('Notes'), RESTORE)
    until(lambda: sits_on('Notes'), 'and goes back up afterwards')
    for what, hidden in (('he hides over a full screen', True), ('and comes back', False)):
        front('Notes')
        user.keybd_event(0x7A, 0, 0, 0)  # F11
        user.keybd_event(0x7A, 0, 2, 0)
        until(lambda: (outline('Notes')[2] >= user.GetSystemMetrics(0)) == hidden, 'Notes changes its size')
        until(lambda: visible() != hidden, what)
    until(lambda: sits_on('Notes'), 'to where he was')

    before = ask('state')['presses']
    for _ in range(12):
        key(True)
        time.sleep(0.05)
        key(False)
        time.sleep(0.15)
    until(lambda: ask('state')['presses'] - before == 12, 'he notices 12 of 12 keys')

    # Beside him, clicks reach the window behind. On him they don't, and the keyboard stays where it was.
    x, y = tom()
    before = clicks(notes)
    mouse(x + big(20), y + big(HEIGHT - 2))
    time.sleep(0.5)
    button(True)
    button(False)
    until(lambda: clicks(notes) == before + 1, 'clicks beside him reach the window behind')
    mouse(x + big(LEFT + 90), y + big(ABOVE + 130))
    time.sleep(0.6)
    button(True)
    time.sleep(0.1)
    button(False)
    time.sleep(0.6)
    assert clicks(notes) == before + 1, 'a click on him is his'
    until(lambda: user.GetForegroundWindow() == find('Notes'), 'touching him leaves the keyboard alone')

    menu = lambda: bool(user.FindWindowW('#32768', None)) and bool(user.IsWindowVisible(user.FindWindowW('#32768', None)))
    button(True, RIGHT_BUTTON)
    button(False, RIGHT_BUTTON)
    until(menu, 'the right button on him opens the menu')
    user.keybd_event(0x1B, 0, 0, 0)  # Esc
    user.keybd_event(0x1B, 0, 2, 0)
    until(lambda: not menu() and user.GetForegroundWindow() == find('Notes'), 'and the keyboard goes back when it closes')

    def pull(across, down):
        x, y = tom()
        at = [x + big(LEFT + 90), y + big(ABOVE + 130)]
        mouse(*at)
        time.sleep(0.6)
        button(True)
        for step in range(1, 41):
            mouse(at[0] + across * step / 40, at[1] + down * step / 40)
            time.sleep(0.02)
        time.sleep(0.2)
        button(False)
        time.sleep(0.6)
        return x + across, y + down

    goal = pull(-150, 10)
    until(lambda: sits_on('Notes') and abs(tom()[0] - goal[0]) < 8, 'pulled along the edge, he stays on it')
    goal = pull(120, -160)
    until(lambda: max(abs(tom()[0] - goal[0]), abs(tom()[1] - goal[1])) < 8, 'pulled away, he stays where he was dropped')
    place = tom()
    ask('quit')
    app.wait(10)
    app = start()
    until(lambda: tom() == place, 'he remembers his place after a restart')

    # The notes under him.
    def press():
        x, y = tom()
        mouse(x + big(LEFT + 20), y + big(ABOVE + 175 + 16))
        time.sleep(0.6)
        button(True)
        time.sleep(0.1)
        button(False)
    front('Notes')
    press()
    until(lambda: ask('where')['box'][2:] == [big(WIDTH), big(OPEN_HEIGHT)], 'the strip under him opens')
    until(lambda: user.GetForegroundWindow() == find('Tom'), 'and takes the keyboard')
    time.sleep(0.5)
    for _ in range(3):
        key(True)
        key(False)
        time.sleep(0.1)
    until(lambda: '"aaa"' in json.loads(open(f'{FOLDER}/zaker.json', encoding='utf-8').read()).get('zaker:note', ''), 'what is typed there is saved')
    picture()
    press()
    until(lambda: ask('where')['box'][2:] == [big(WIDTH), big(HEIGHT)] and tom() == place, 'it closes, and he is where he was')
    until(lambda: user.GetForegroundWindow() == find('Notes'), 'and the window in front has the keyboard again')

    # Sessions, from the menu in the taskbar.
    choose = lambda name: ask('choose', name=name)
    session = lambda: ask('state')['session']

    def saved():
        with open(f'{FOLDER}/zaker.json', encoding='utf-8') as file:
            return json.load(file)
    ended = lambda: [json.loads(text)['data']['outcome'] for name, text in saved().items() if name.startswith('zaker:history:')]
    choose('focus')
    until(lambda: session() == 'focus', 'a focus session starts')
    until(lambda: 'zaker:session' in saved(), 'it is saved')
    app.kill()
    app.wait()
    time.sleep(2)  # its web engine stops too
    app = start()
    until(lambda: session() == 'focus', 'it goes on after a crash')

    # His page can crash. The session has to survive that.
    subprocess.run(['powershell', '-NoProfile', '-Command', '''
        Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" |
            Where-Object { $_.CommandLine -match '--type=renderer' -and $_.CommandLine -match 'zaker' } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force }'''], check=True)
    until(lambda: 'ready' in app.stdout.readline() and session() == 'focus', 'he comes back when his page crashes', 15)

    # A browser with a blocked website in front.
    browser = Browser()
    until(lambda: any((one.get('state') or {}).get('session') for one in browser.heard), 'the browser hears about the session')
    browser.say(do='reach', id='tab', button=[300, 100])
    until(lambda: {'tap': 'tab'} in browser.heard, 'he taps on the tab', 14)
    browser.say(do='gone', id='tab')
    until(lambda: ask('where')['box'][2:] == [big(WIDTH), big(HEIGHT)], 'and takes his paw back')
    browser.leave()

    # Blocking.
    minimised = lambda title: bool(user.IsIconic(find(title)))
    pretend('Game')
    until(lambda: minimised('Game'), 'a blocked app is minimised', 14)
    until(lambda: ask('where')['box'][2:] == [big(WIDTH), big(HEIGHT)], 'his window is small again')
    assert not minimised('Notes'), 'other windows stay'
    user.ShowWindow(find('Game'), MAXIMISE)
    until(lambda: not minimised('Game'), 'it is opened again, as large as the screen')
    until(lambda: minimised('Game'), 'and minimised again', 14)
    time.sleep(1.5)

    choose('emergency')
    until(lambda: session() is None and ended() == ['emergency'], 'the emergency exit ends it')
    user.ShowWindow(find('Game'), RESTORE)
    time.sleep(4)
    assert not minimised('Game'), 'nothing is blocked without a session'
    ask('session', kind='focus', seconds=2)
    until(lambda: session() is None and any(name.startswith('zaker:demo:') for name in saved()), 'a short session finishes by itself')
    choose('pause')
    until(lambda: not visible(), 'he can be hidden')
    choose('pause')
    until(visible, 'and shown again')
    choose('home')
    until(lambda: find('Zaker'), 'the window of Zaker opens')
    time.sleep(3)
    picture()
    choose('quit')
    app.wait(10)
    print('Everything works.')


try:
    main()
finally:
    for process, program in OPEN:
        process.kill()
        process.wait()
        try:
            os.remove(program)
        except OSError:
            pass
