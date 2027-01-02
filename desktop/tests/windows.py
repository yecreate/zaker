#!/usr/bin/env python3
"""Tries the app on a pretend desktop, with pretend windows, a pretend mouse and pretend keys.

    windows.py PROGRAM

PROGRAM is built with --features measure. It needs an X server of its own with a window
manager, such as Xvfb and xfwm4. Never run this on the desktop you are using.
"""
import ctypes
import json
import os
import socket
import subprocess
import sys
import tempfile
import time

PROGRAM = os.path.abspath(sys.argv[1])
FOLDER = tempfile.mkdtemp(prefix='zaker-')
SOCKET = f'{FOLDER}/socket'
# A pretend pactl, which says who uses the microphone.
os.mkdir(f'{FOLDER}/bin')
with open(f'{FOLDER}/bin/pactl', 'w') as file:
    file.write(f'#!/bin/sh\n[ ! -e {FOLDER}/calls ] || cat {FOLDER}/calls\n')
os.chmod(f'{FOLDER}/bin/pactl', 0o755)
LEFT, ABOVE, BELOW, FLOOR = 40, 16, 54, 15  # as in app/src/places.rs
WIDTH, HEIGHT = 299, 260
STRIP, OPEN_HEIGHT = 32, 408  # the notes under him, and his window while they are open

X = ctypes.CDLL('libX11.so.6')
T = ctypes.CDLL('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
display = ctypes.c_void_p(X.XOpenDisplay(None))
NOW = ctypes.c_ulong(0)


def mouse(x, y):
    T.XTestFakeMotionEvent(display, -1, int(x), int(y), NOW)
    X.XFlush(display)


def button(down, which=1):
    T.XTestFakeButtonEvent(display, which, int(down), NOW)
    X.XFlush(display)


def key(down):
    T.XTestFakeKeyEvent(display, X.XKeysymToKeycode(display, ctypes.c_ulong(0x61)), int(down), NOW)
    X.XFlush(display)


def ask(do, **about):
    with socket.socket(socket.AF_UNIX) as line:
        line.settimeout(20)
        line.connect(SOCKET)
        line.sendall((json.dumps({'do': do, **about}) + '\n').encode())
        return json.loads(line.makefile().readline())


def start(saved=None):
    if saved:
        with open(f'{FOLDER}/zaker.json', 'w') as file:
            json.dump(saved, file)
    app = subprocess.Popen([PROGRAM, '--socket', SOCKET, '--data', FOLDER], stdout=subprocess.PIPE, text=True,
                           env={**os.environ, 'PATH': f'{FOLDER}/bin:{os.environ["PATH"]}'})
    assert 'ready' in app.stdout.readline()
    time.sleep(1)
    return app


PRETEND = '''
import gi, sys
gi.require_version("Gtk", "3.0")
from gi.repository import GLib
GLib.set_prgname(sys.argv[1].lower())
from gi.repository import Gtk
title, own_frame = sys.argv[1], sys.argv[2] == "own"
window = Gtk.Window(title=title)
if own_frame: window.set_titlebar(Gtk.HeaderBar(title=title, show_close_button=True))
window.set_default_size(700, 260)
window.add_events(256)
window.connect("button-press-event", lambda *_: print("clicked", flush=True))
window.connect("destroy", Gtk.main_quit)
window.show_all()
Gtk.main()
'''


def pretend(title, frame='usual'):
    window = subprocess.Popen([sys.executable, '-c', PRETEND, title, frame], stdout=subprocess.PIPE, text=True)
    until(lambda: title in run('wmctrl', '-l'), f'{title} opens')
    os.set_blocking(window.stdout.fileno(), False)
    return window


def printed(window):
    """What a pretend window has printed since the last time."""
    try:
        return os.read(window.stdout.fileno(), 9999).decode()
    except BlockingIOError:
        return ''


def run(*words):
    return subprocess.run(words, capture_output=True, text=True, check=False).stdout


def change(title, *what):
    run('wmctrl', '-F', '-r', title, *what)


def outline(title):
    """The window as it is seen: left, top, width and height."""
    about = run('xwininfo', '-name', title)
    number = lambda words: int(next(line for line in about.splitlines() if words in line).split(':')[1])
    x, y = number('Absolute upper-left X'), number('Absolute upper-left Y')
    width, height = number('Width'), number('Height')
    inside = run('xprop', '-name', title, '_GTK_FRAME_EXTENTS')
    around = run('xprop', '-name', title, '_NET_FRAME_EXTENTS')
    sides = lambda text: [int(side) for side in text.split('=')[1].split(',')] if '=' in text else [0] * 4
    left, right, top, bottom = [-side for side in sides(inside)] if '=' in inside else sides(around)
    return x - left, y - top, width + left + right, height + top + bottom


def tom():
    return ask('where')['box'][:2]


def visible():
    return 'IsViewable' in run('xwininfo', '-name', 'Tom')


def screen(name):
    if picture := os.environ.get(name):
        subprocess.run(['import', '-window', 'root', picture], check=False)


def until(check, what, seconds=6):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return print(f'ok    {what}', flush=True)
        time.sleep(0.1)
    raise SystemExit(f'WRONG {what}: Tom is at {tom()}, windows:\n' + run('wmctrl', '-lG'))


def sits_on(title, under=STRIP):
    x, y, width, _ = outline(title)
    left, top = tom()
    return top + HEIGHT - BELOW - FLOOR + under == y and x <= left + LEFT + 101 <= x + width


def in_corner():
    left, top = tom()
    return left > SCREEN[0] - WIDTH - 10 and top + HEIGHT - BELOW - FLOOR + STRIP == SCREEN[1]


SCREEN = [X.XDisplayWidth(display, 0), X.XDisplayHeight(display, 0)]


def main():
    app = start({
        'zaker:rules': json.dumps({'version': 1, 'data': {'mode': 'default', 'blocked': ['app:game'], 'allowed': []}}),
    })
    notes = pretend('Notes')
    change('Notes', '-e', '0,150,380,-1,-1')
    until(lambda: sits_on('Notes'), 'he sits on the window in front')
    change('Notes', '-e', '0,220,430,-1,-1')
    until(lambda: sits_on('Notes'), 'he follows when it moves')

    drawn = pretend('Drawn', 'own')
    change('Drawn', '-e', '0,60,300,-1,-1')
    until(lambda: sits_on('Drawn'), 'he sits on a window that draws its own frame')
    drawn.kill()
    until(lambda: sits_on('Notes'), 'he goes to the next window when it closes')

    change('Notes', '-b', 'add,maximized_vert,maximized_horz')
    until(in_corner, 'he sits in the corner of a maximised window')
    change('Notes', '-b', 'remove,maximized_vert,maximized_horz')
    until(lambda: sits_on('Notes'), 'and goes back up afterwards')
    change('Notes', '-b', 'add,fullscreen')
    until(lambda: not visible(), 'he hides over a full screen')
    change('Notes', '-b', 'remove,fullscreen')
    until(lambda: visible() and sits_on('Notes'), 'and comes back')

    # Keys, wherever they are typed.
    before = ask('state')['presses']
    for _ in range(12):
        key(True)
        time.sleep(0.05)
        key(False)
        time.sleep(0.15)
    until(lambda: ask('state')['presses'] - before == 12, 'he notices 12 of 12 keys')

    # Beside him, clicks reach the window behind.
    x, y = tom()
    printed(notes)
    mouse(x + 20, y + HEIGHT - 2)
    time.sleep(0.5)
    button(True)
    button(False)
    until(lambda: 'clicked' in printed(notes), 'clicks beside him reach the window behind')

    # The right button on him opens the menu.
    def menus():
        ours = [line.split()[0] for line in run('xwininfo', '-root', '-tree').splitlines() if '("zaker"' in line.lower()]
        return sum('IsViewable' in run('xwininfo', '-id', name) for name in ours)

    x, y = tom()
    before = menus()
    mouse(x + LEFT + 90, y + ABOVE + 130)
    time.sleep(0.6)
    button(True, 3)
    button(False, 3)
    until(lambda: menus() > before, 'the right button on him opens the menu')
    mouse(5, 5)
    button(True)
    button(False)
    until(lambda: menus() == before, 'and a click elsewhere closes it')

    # Hold him and pull.
    def pull(across, down):
        x, y = tom()
        at = [x + LEFT + 90, y + ABOVE + 130]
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
    until(lambda: sits_on('Notes') and abs(tom()[0] - goal[0]) < 6, 'pulled along the edge, he stays on it')
    change('Notes', '-e', '0,260,400,-1,-1')
    until(lambda: sits_on('Notes'), 'and still follows')
    goal = pull(120, -160)
    until(lambda: max(abs(tom()[0] - goal[0]), abs(tom()[1] - goal[1])) < 6, 'pulled away, he stays where he was dropped')
    place = tom()
    change('Notes', '-e', '0,200,440,-1,-1')
    time.sleep(0.6)
    assert tom() == place, 'he should have stayed'

    ask('quit')
    app.wait(10)
    app = start()
    until(lambda: tom() == place, 'he remembers his place after a restart')

    # The notes under him.
    saved = lambda: json.load(open(f'{FOLDER}/zaker.json'))
    note = lambda: json.loads(saved().get('zaker:note', '{"data": {"text": ""}}'))['data']['text']
    size = lambda: ask('where')['box'][2:]

    def active():
        window = run('xprop', '-root', '_NET_ACTIVE_WINDOW').split('#')[-1].split(',')[0].strip()
        name = run('xprop', '-id', window, 'WM_NAME').split('"')
        return name[1] if len(name) > 1 else ''

    def press(x, y):
        mouse(x, y)
        time.sleep(0.6)
        button(True)
        time.sleep(0.1)
        button(False)
    on_strip = lambda: (tom()[0] + LEFT + 20, tom()[1] + ABOVE + 175 + 16)
    run('wmctrl', '-R', 'Notes')
    before = tom()
    press(*on_strip())
    until(lambda: size() == [WIDTH, OPEN_HEIGHT], 'the strip under him opens')
    until(lambda: active() == 'Tom', 'and takes the keyboard')
    until(lambda: tom()[1] + OPEN_HEIGHT <= SCREEN[1] and tom()[0] >= 0, 'all of it is on the screen')
    time.sleep(0.5)
    for _ in range(3):
        key(True)
        key(False)
        time.sleep(0.1)
    until(lambda: note() == 'aaa', 'what is typed there is saved')
    screen('OPEN_PICTURE')
    press(*on_strip())
    until(lambda: size() == [WIDTH, HEIGHT] and tom() == before, 'it closes, and he is where he was')
    until(lambda: active() == 'Notes', 'and the window in front has the keyboard again')
    x, y = on_strip()
    mouse(x, y)
    time.sleep(0.6)
    button(True)
    for step in range(1, 21):
        mouse(x - 3 * step, y - 2 * step)
        time.sleep(0.02)
    button(False)
    until(lambda: tom() == [before[0] - 60, before[1] - 40], 'pulling the strip takes him along')
    time.sleep(0.5)
    assert size() == [WIDTH, HEIGHT], 'that is not a click'

    # Sessions, from the menu in the panel.
    choose = lambda name: ask('choose', name=name)
    session = lambda: ask('state')['session']
    ended = lambda: [json.loads(text)['data']['outcome'] for name, text in saved().items() if name.startswith('zaker:history:')]
    choose('focus')
    until(lambda: session() == 'focus', 'a focus session starts')
    until(lambda: 'zaker:session' in saved(), 'it is saved')
    app.kill()
    app.wait()
    app = start()
    until(lambda: session() == 'focus', 'it goes on after a crash')

    # His page can crash. The session has to survive that.
    for page in run('pgrep', '-P', str(app.pid), '-f', 'WebKitWebProcess').split():
        os.kill(int(page), 9)
    until(lambda: 'ready' in app.stdout.readline() and session() == 'focus', 'he comes back when his page crashes', 15)

    # Blocking.
    minimised = lambda title: 'Iconic' in run('xprop', '-name', title, 'WM_STATE')
    with open(f'{FOLDER}/calls', 'w') as file:
        file.write('Source Output #1\n\tCorked: no\n\tProperties:\n\t\tapplication.name = "Game"\n')
    game = pretend('Game')
    time.sleep(6)
    assert not minimised('Game'), 'a call is left alone'
    os.remove(f'{FOLDER}/calls')
    until(lambda: minimised('Game'), 'a blocked app is minimised', 12)
    until(lambda: ask('where')['box'][2:] == [WIDTH, HEIGHT], 'his window is small again')
    assert not minimised('Notes'), 'other windows stay'
    run('wmctrl', '-R', 'Game')
    change('Game', '-b', 'add,maximized_vert,maximized_horz')
    until(lambda: not minimised('Game'), 'it is opened again, as large as the screen')
    until(lambda: minimised('Game'), 'and minimised again', 12)
    run('wmctrl', '-R', 'Game')
    change('Game', '-b', 'add,fullscreen')
    until(lambda: minimised('Game'), 'even over the full screen', 14)
    time.sleep(1.5)

    choose('emergency')
    until(lambda: session() is None and ended() == ['emergency'], 'the emergency exit ends it')
    run('wmctrl', '-R', 'Game')
    time.sleep(4)
    assert not minimised('Game'), 'nothing is blocked without a session'
    game.kill()
    choose('rest')
    until(lambda: session() == 'break', 'a break starts')
    choose('rest')
    until(lambda: session() is None, 'and can be skipped')
    ask('session', kind='focus', seconds=2)
    until(lambda: session() is None and any(name.startswith('zaker:demo:') for name in saved()), 'a short session finishes by itself')
    choose('pause')
    until(lambda: not visible(), 'he can be hidden')
    choose('pause')
    until(visible, 'and shown again')

    choose('home')
    until(lambda: 'Zaker' in run('wmctrl', '-l'), 'the window of Zaker opens')
    time.sleep(2)
    screen('PICTURE')

    choose('quit')
    app.wait(10)
    notes.kill()
    print('Everything works.')


main()
