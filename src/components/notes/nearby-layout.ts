// The note page's two columns. The map is 552px wide inside a 1px border and
// the words 46ch, 506px, with a 40px gap, so the map sits beside the words from
// 1100px of page and under them below that. A container query reads the page's
// own width, whether or not the sidebar is open. The words keep their width;
// the map's column takes what is left.
export const nearbyGrid = "grid gap-10 @min-[68.75rem]:grid-cols-[minmax(0,1fr)_34.625rem]";
export const nearbyColumn =
  "flex min-w-0 flex-col @min-[68.75rem]:sticky @min-[68.75rem]:top-6 @min-[68.75rem]:self-start";
