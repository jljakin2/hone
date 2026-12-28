// Which columns of a table the writer has hidden, and whether they see its
// rows as cards, kept in a cookie for each list so the server sends the page
// already showing it.

/** A column of a table, after the title, which is always the first. */
export type TableColumn = {
  id: string;
  label: string;
  /** What it holds. Words, unless it says. */
  as?: "count" | "tags" | "date";
  /** Words that need more room than one or two, such as a source's title. */
  wide?: boolean;
  /** The sort its heading asks for, one of the list's own. */
  sort?: string;
  /** Its words in the order they come in, where that is not by their letters. */
  order?: string[];
  /** That sort starts from the most, or the newest. */
  falls?: boolean;
};

export const columnsCookie = (list: string) => `hidden_columns_${list}`;

/** The ids of the hidden columns, from the cookie's value. */
export const hiddenFrom = (value: string | undefined): string[] => (value ? value.split(".").filter((id) => /^[a-z]+$/.test(id)) : []);

export const hiddenValue = (hidden: string[]): string => hidden.join(".");

/** Whether a list is seen as a table or as cards. */
export const viewCookie = (list: string) => `view_${list}`;
export const cardsValue = "cards";
