// Kontrol HP: joystick (nipplejs) di kiri, geser kanan untuk melihat, tombol hanya muncul bila bisa dipakai.
import nipplejs from 'nipplejs';

const RUN = 1.35; // dorong joystick melewati lingkarannya = lari

export function createTouch({ stick, keys, look, actions }) {
  const area = document.getElementById('touch');
  area.hidden = false;
  area.innerHTML = '<div id="stickzone"></div><div id="lookzone"></div>';
  area.oncontextmenu = e => e.preventDefault();

  const rest = () => { stick.x = stick.y = 0; keys.delete('ShiftLeft'); };
  const joystick = nipplejs.create({ zone: area.querySelector('#stickzone'), mode: 'dynamic', size: 120 });
  joystick.on('move', ({ data }) => {
    stick.x = data.vector.x; stick.y = data.vector.y;
    data.force > RUN ? keys.add('ShiftLeft') : keys.delete('ShiftLeft');
  });
  joystick.on('end', rest);

  // Jari kanan: putar pandangan.
  const view = area.querySelector('#lookzone'), fingers = new Map();
  view.onpointerdown = e => { view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); };
  view.onpointermove = e => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    look((e.clientX - last[0]) * 2.5, (e.clientY - last[1]) * 2.5);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  view.onpointerup = view.onpointercancel = e => fingers.delete(e.pointerId);

  // Tombol: down saat disentuh, up saat dilepas (atau saat tombolnya hilang).
  const buttons = {};
  function add(id, label, { down, move, up }) {
    const b = document.createElement('button');
    b.id = `t-${id}`; b.textContent = label; b.hidden = true;
    let pointer = null;
    const end = cancelled => { if (pointer === null) return; pointer = null; b.classList.remove('down'); up?.(cancelled); };
    b.onpointerdown = e => {
      e.preventDefault();
      if (pointer !== null) return;
      pointer = e.pointerId; b.setPointerCapture(pointer); b.classList.add('down'); down?.(e);
    };
    b.onpointermove = e => { if (e.pointerId === pointer) move?.(e); };
    b.onpointerup = e => { if (e.pointerId === pointer) end(false); };
    b.onpointercancel = b.onlostpointercapture = e => { if (e.pointerId === pointer) end(true); };
    area.append(b);
    buttons[id] = { b, end };
  }

  let run = null;
  add('action', '', { down: () => run?.() });

  // Pintu: tahan lalu geser (atas = dorong, bawah = tarik, samping ikut arah ayun). Ketuk = buka/tutup.
  let door = -1, grabbed = -1, x = 0, y = 0, moved = 0, since = 0;
  add('door', '↕ PINTU', {
    down(e) { grabbed = door; x = e.clientX; y = e.clientY; moved = 0; since = performance.now(); actions.grab(grabbed); },
    move(e) {
      const dx = e.clientX - x, dy = e.clientY - y;
      x = e.clientX; y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      actions.drag(dx * 4, -dy * 4);
    },
    up(cancelled) {
      actions.release();
      if (!cancelled && moved < 12 && performance.now() - since < 300) actions.toggle(grabbed);
    },
  });
  add('throw', 'Lempar', { down: actions.throwItem });
  add('uv', 'UV', { down: actions.flash });
  add('light', 'Senter', { down: actions.light });
  add('crouch', 'Jongkok', { down: actions.crouch });
  add('charge', 'Tahan: cas', { down: () => keys.add('KeyR'), up: () => keys.delete('KeyR') });
  add('prev', '◀', { down: () => actions.camera(-1) });
  add('next', '▶', { down: () => actions.camera(1) });
  add('pause', 'II', { down: actions.pause });

  const show = (id, label) => {
    const { b, end } = buttons[id], on = !!label;
    if (on && label !== true && b.textContent !== label) b.textContent = label;
    if (b.hidden === !on) return;
    b.hidden = !on;
    if (!on) end(true);
  };

  return {
    // Dipanggil tiap frame dengan hal-hal yang bisa dilakukan sekarang.
    update(c) {
      run = c.action?.run ?? null;
      door = c.door ?? -1;
      show('action', c.action?.label);
      show('door', door >= 0);
      for (const id of ['throw', 'uv', 'light', 'crouch', 'charge', 'pause']) show(id, c[id]);
      show('prev', c.cams); show('next', c.cams);
    },
  };
}
