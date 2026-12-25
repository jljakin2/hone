"use client";

import {
  BaseEdge,
  type EdgeProps,
  getBezierPath,
  type InternalNode,
  Position,
  useInternalNode,
} from "@xyflow/react";

type Box = { x: number; y: number; width: number; height: number };

const boxOf = (node: InternalNode): Box => ({
  ...node.internals.positionAbsolute,
  width: node.measured.width ?? 0,
  height: node.measured.height ?? 0,
});

/**
 * Where an arrow leaves one card and reaches the next: the two sides that
 * face each other, at their middles. A card under or over another is joined
 * top to bottom, and one beside another side to side. Cards apart both ways
 * are joined across the wider gap, except that an arrow going back up the
 * board always leaves by the side: the top of a card is where the arrow
 * before it arrives.
 */
export function facingSides(from: Box, to: Box) {
  const across = Math.max(to.x - (from.x + from.width), from.x - (to.x + to.width));
  const down = Math.max(to.y - (from.y + from.height), from.y - (to.y + to.height));
  const up = to.y + to.height <= from.y;
  const middle = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const [a, b] = [middle(from), middle(to)];
  if (across > 0 && (across > down || up)) {
    const right = b.x > a.x;
    return {
      sourceX: right ? from.x + from.width : from.x,
      sourceY: a.y,
      sourcePosition: right ? Position.Right : Position.Left,
      targetX: right ? to.x : to.x + to.width,
      targetY: b.y,
      targetPosition: right ? Position.Left : Position.Right,
    };
  }
  const below = b.y > a.y;
  return {
    sourceX: a.x,
    sourceY: below ? from.y + from.height : from.y,
    sourcePosition: below ? Position.Bottom : Position.Top,
    targetX: b.x,
    targetY: below ? to.y : to.y + to.height,
    targetPosition: below ? Position.Top : Position.Bottom,
  };
}

/** An arrow of the order: one curve between the nearest sides of its two cards, with its head on the card it leads to. */
export function OrderEdge({ id, source, target, markerEnd, style }: EdgeProps) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to) return null;
  const [path] = getBezierPath(facingSides(boxOf(from), boxOf(to)));
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} interactionWidth={24} />;
}
