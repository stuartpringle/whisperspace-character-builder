import { useRef, useState, type DragEvent } from "react";

const isInteractiveTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && Boolean(target.closest("button, input, select, textarea, a, [data-no-drag='true']"));

/**
 * Drag-to-reorder for a list of cards. The list moves live while dragging (at most every
 * 80 ms, to avoid flicker). `cardProps(i)` goes on the drop target (the card), `handleProps(i)`
 * on the draggable row; drags that start on buttons or inputs are ignored. `cardClass(i)`
 * gives " dragging" / " drag-over" for styling.
 */
export function useDragReorder(move: (from: number, to: number) => void) {
  // getData() is empty during dragover in browsers, so the dragged row is tracked in state.
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const lastMoveAt = useRef(0);
  const reset = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    cardClass: (index: number) => `${dragging === index ? " dragging" : ""}${over === index ? " drag-over" : ""}`,
    cardProps: (index: number) => ({
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (dragging === null) return;
        const now = Date.now();
        if (dragging !== index && over !== index && now - lastMoveAt.current > 80) {
          move(dragging, index);
          setDragging(index);
          lastMoveAt.current = now;
        }
        setOver(index);
      },
      onDragLeave: () => setOver(null),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        reset();
      },
    }),
    handleProps: (index: number) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        if (isInteractiveTarget(event.target)) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
        setDragging(index);
      },
      onDragEnd: reset,
    }),
  };
}
