// How the writer last chose to see their essays, kept in a cookie so the server sends the page already showing it.
export const essaysViewCookie = "essays_view";

export type EssaysView = "list" | "board";

export const viewFrom = (value: string | undefined): EssaysView => (value === "board" ? "board" : "list");
