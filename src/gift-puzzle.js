import { number } from './arabic.js';
import { createPuzzleBoard } from './puzzle-board.js';

const gifts = [
  { name: 'مثلّجات', title: 'هديّتكِ مثلّجات', file: 'ice-cream.webp' },
  { name: 'شوكولاتة', title: 'هديّتكِ شوكولاتة', file: 'chocolate.webp' },
  { name: 'مصّاصة', title: 'هديّتكِ مصّاصة', file: 'lollipop.webp' },
];
const giftImage = gift => `${import.meta.env.BASE_URL}assets/gifts/${gift.file}`;

function celebrate(mat) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['var(--pink)', '#ffb321', 'var(--mint)', '#996ded'];
  for (let index = 0; index < 48; index++) {
    const bit = document.createElement('span');
    bit.style.background = colors[index % colors.length];
    mat.append(bit);
    const x = (Math.random() - .5) * mat.clientWidth;
    const y = -60 - Math.random() * 135;
    const flight = bit.animate([
      { transform: 'scale(.2)' },
      { transform: `translate(${x * .77}px, ${y}px) rotate(220deg)`, offset: .4 },
      { transform: `translate(${x}px, 210px) rotate(590deg)` },
    ], { duration: 900 + Math.random() * 700, easing: 'ease-out' });
    flight.onfinish = () => bit.remove();
  }
}

function showGifts(collection, total) {
  collection.hidden = total === 0;
  const list = collection.querySelector('ul');
  list.replaceChildren();
  for (const [index, gift] of gifts.entries()) {
    const count = Math.ceil((total - index) / gifts.length);
    if (count <= 0) break;
    const item = document.createElement('li');
    const picture = new Image();
    picture.src = giftImage(gift);
    picture.alt = '';
    item.append(picture, count === 1 ? gift.name : `${gift.name} × ${number(count)}`);
    list.append(item);
  }
}

export function createGiftPuzzle(savePiece) {
  const find = id => document.getElementById(id);
  const dialog = find('gift-puzzle');
  const opener = find('open-puzzle');
  const action = find('puzzle-action');
  const piece = find('puzzle-piece');
  const canvas = find('puzzle-board');
  const track = Array.from({ length: 7 }, () => find('puzzle-track').appendChild(document.createElement('span')));
  const pieces = find('pieces');
  pieces.innerHTML = '<svg><use href="#piece"/></svg>'.repeat(7);
  const board = createPuzzleBoard(canvas, piece, () => {
    const previous = placed;
    const focused = document.activeElement === piece;
    savePiece(nextDay);
    if (focused) action.focus({ preventScroll: true });
    if (placed > previous && placed % 7 === 0) celebrate(canvas.parentElement);
  });
  let placed = 0;
  let nextDay;
  let showingGift = false;

  function render() {
    const completed = Math.floor(placed / 7);
    const gift = gifts[(completed - Number(showingGift)) % gifts.length];
    const count = showingGift ? 7 : placed % 7;
    const ready = Boolean(nextDay) && !showingGift;
    const day = count + Number(ready);
    find('puzzle-day').textContent = day ? `اليوم ${number(day)} من ٧` : '٠ من ٧ قطع';
    for (const [index, segment] of track.entries()) {
      segment.className = index < count ? 'placed' : index < day ? 'earned' : '';
    }

    const title = find('puzzle-title');
    const note = find('puzzle-note');
    action.textContent = 'العودة للخطة';
    if (showingGift) {
      title.textContent = gift.title;
      note.textContent = 'ما شاء الله، تدرّبتِ سبعة أيام. أري بابا لوحتكِ المكتملة.';
      if (nextDay) action.textContent = 'اللوحة التالية';
    } else if (ready) {
      title.textContent = 'كسبتِ قطعة جديدة';
      note.textContent = 'اسحبي قطعتكِ إلى مكانها أو اضغطي عليها';
      action.textContent = 'ضعي القطعة';
    } else if (count) {
      title.textContent = 'ما شاء الله';
      note.textContent = count === 6 ? 'بقي يوم واحد على هديّتكِ' : `جمعتِ ${number(count)} من ٧ قطع. عودي غدًا لقطعة جديدة.`;
    } else {
      title.textContent = 'ما هديّتكِ يا ترى؟';
      note.textContent = 'تكسبين قطعة في كل يوم تدريب. أكملي القطع السبع لتكتشفي هديّتكِ.';
    }

    canvas.setAttribute('aria-label', showingGift ? gift.name : `${number(count)} من ٧ قطع في مكانها`);
    board.show(giftImage(gift), count, ready);
    showGifts(find('puzzle-gifts'), completed);
  }

  function open() {
    render();
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  opener.addEventListener('click', open);
  find('close-puzzle').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', board.reset);
  action.addEventListener('click', () => {
    if (!nextDay) dialog.close();
    else if (showingGift) {
      showingGift = false;
      render();
    } else board.place();
  });

  return {
    open,
    close: () => dialog.close(),
    update(progress) {
      const changed = placed !== progress.placed || nextDay !== progress.nextDay;
      // Pause on the reveal even if more saved practice days are waiting.
      const justFinished = dialog.open && progress.placed > placed;
      placed = progress.placed;
      nextDay = progress.nextDay;
      if (changed) showingGift = placed > 0 && placed % 7 === 0 && (!nextDay || justFinished);
      opener.hidden = false;
      const count = showingGift ? 7 : placed % 7;
      for (const [index, icon] of [...pieces.children].entries()) {
        icon.classList.toggle('placed', index < count);
        icon.classList.toggle('earned', Boolean(nextDay) && index === count);
      }
      find('puzzle-count').textContent = `${number(count)} من ٧ قطع`;
      find('reward-hint').textContent = nextDay ? 'قطعة جديدة تنتظركِ' : showingGift
        ? 'أكملتِ اللوحة' : 'قطعة لكل يوم تدريب';
      opener.firstChild.textContent = nextDay ? 'ضعي قطعتكِ' : showingGift ? 'شاهدي هديّتكِ' : 'افتحي اللوحة';
      if (changed && dialog.open) render();
    },
  };
}
