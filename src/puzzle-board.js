// The board is 360 × 324, drawn at 3x resolution. Each shared edge has
// opposite signs on its two pieces so their tabs and sockets fit together.
function piece(x, y, width, height, top, right, bottom, left) {
  const path = new Path2D();
  path.moveTo(x, y);

  function edge(fromX, fromY, toX, toY, tab) {
    if (tab) {
      const dx = Math.sign(toX - fromX);
      const dy = Math.sign(toY - fromY);
      function point(along, depth) {
        const offset = Math.abs(tab) + along;
        const normal = Math.sign(tab) * depth;
        return [fromX + dx * offset - dy * normal, fromY + dy * offset + dx * normal];
      }
      path.lineTo(...point(-23, 0));
      path.bezierCurveTo(...point(-1, 0), ...point(-19, 9), ...point(-14, 20));
      path.bezierCurveTo(...point(-9, 32), ...point(9, 32), ...point(14, 20));
      path.bezierCurveTo(...point(19, 9), ...point(1, 0), ...point(23, 0));
    }
    path.lineTo(toX, toY);
  }

  edge(x, y, x + width, y, top);
  edge(x + width, y, x + width, y + height, right);
  edge(x + width, y + height, x, y + height, bottom);
  edge(x, y + height, x, y, left);
  path.closePath();
  return { path, x: x + width / 2, y: y + height / 2 };
}

const pieces = [
  piece(0, 0, 180, 108, 0, -54, 120, 0),
  piece(0, 216, 180, 108, 60, 54, 0, 0),
  piece(240, 108, 120, 108, 60, 0, 60, 54),
  piece(120, 108, 120, 108, 0, -54, 0, -54),
  piece(180, 0, 180, 108, 0, 0, -60, 54),
  piece(0, 108, 120, 108, -60, 54, -60, 0),
  piece(180, 216, 180, 108, -120, 0, 0, -54),
];

function drawPiece(context, image, path) {
  context.save();
  context.clip(path);
  if (image.complete && image.naturalWidth) {
    context.drawImage(image, 0, 0, 360, 324);
  } else {
    context.fillStyle = '#ffb7ce';
    context.fill(path);
  }
  context.lineWidth = 3;
  context.strokeStyle = '#ffffffd9';
  context.stroke(path);
  context.restore();
}

export function createPuzzleBoard(board, button, onPlace) {
  const tile = button.querySelector('canvas');
  const context = board.getContext('2d');
  const loose = tile.getContext('2d');
  const image = new Image();
  let placed;
  let target;
  let drag;
  let flight;

  function draw() {
    context.setTransform(3, 0, 0, 3, 0, 0);
    context.fillStyle = '#f1e8df';
    context.fillRect(0, 0, 360, 324);
    loose.resetTransform();
    loose.clearRect(0, 0, tile.width, tile.height);
    if (placed === pieces.length && image.complete && image.naturalWidth) {
      context.drawImage(image, 0, 0, 360, 324);
      return;
    }

    context.lineWidth = 3;
    context.strokeStyle = '#fffcf7';
    for (const { path } of pieces) context.stroke(path);
    for (const { path } of pieces.slice(0, placed)) drawPiece(context, image, path);
    if (!target) return;
    context.save();
    context.fillStyle = '#fff7dd';
    context.fill(target.path);
    context.setLineDash([6, 5]);
    context.lineWidth = 2.6;
    context.strokeStyle = '#ac5c13';
    context.stroke(target.path);
    context.restore();
    loose.scale(3, 3);
    loose.translate(115 - target.x, 85 - target.y);
    drawPiece(loose, image, target.path);
  }

  image.onload = draw;

  function distance() {
    const mat = board.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    return {
      x: mat.left + target.x * mat.width / 360 - rect.left - rect.width / 2,
      y: mat.top + target.y * mat.height / 324 - rect.top - rect.height / 2,
      scale: mat.width * tile.width / (rect.width * board.width),
    };
  }

  function reset() {
    drag = undefined;
    flight?.cancel();
    flight = undefined;
    button.style.transform = '';
  }

  function place() {
    if (!target || flight || drag) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      reset();
      onPlace();
      return;
    }
    const { x, y, scale } = distance();
    flight = tile.animate([
      { transform: getComputedStyle(tile).transform },
      { transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(0deg)` },
    ], { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
    flight.onfinish = () => {
      reset();
      onPlace();
    };
  }

  button.addEventListener('click', event => {
    if (event.detail === 0) place();
  });
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || flight) return;
    button.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  button.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    button.style.transform = `translate(${event.clientX - drag.x}px, ${event.clientY - drag.y}px)`;
  });
  button.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const tap = Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 9;
    drag = undefined;
    const { x, y } = distance();
    if (tap || Math.hypot(x, y) < board.offsetWidth * .24) place();
    else reset();
  });
  button.addEventListener('lostpointercapture', () => {
    if (drag) reset();
  });
  board.addEventListener('click', event => {
    const x = event.offsetX * board.width / board.clientWidth;
    const y = event.offsetY * board.height / board.clientHeight;
    if (target && context.isPointInPath(target.path, x, y)) place();
  });

  return {
    place,
    reset,
    show(src, count, ready) {
      reset();
      placed = count;
      target = ready ? pieces[placed] : undefined;
      button.hidden = !ready;
      if (image.getAttribute('src') !== src || (image.complete && !image.naturalWidth)) image.src = src;
      draw();
    },
  };
}
