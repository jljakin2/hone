// Mobbin screens each shell option was judged against (searched 2026-12-12).
// Linked, never copied: the comparison page shows the link and one line on
// what was taken.

export type Reference = {
  app: string;
  screen: string;
  url: string;
  taken: string;
};

export type ShellOption = {
  letter: "A" | "B";
  name: string;
  href: "/shell/a" | "/shell/b";
  summary: string;
  references: Reference[];
};

const mobbin = (id: string) => `https://mobbin.com/screens/${id}`;

const linearInbox: Reference = {
  app: "Linear",
  screen: "Inbox with an open issue",
  url: mobbin("beb9d6b3-ec34-46d7-9332-320fcb32a338"),
  taken:
    "Three panes: sidebar, a dense list, and the open item filling the rest, with the selected row shaded.",
};

export const shellOptions: ShellOption[] = [
  {
    letter: "A",
    name: "Linear frame",
    href: "/shell/a",
    summary:
      "A full sidebar with every section named. Workspace, search and new note sit at its top; members sit at its foot. On a phone the sidebar moves into a menu sheet.",
    references: [
      linearInbox,
      {
        app: "Linear",
        screen: "Issue with the sidebar open",
        url: mobbin("178f8c31-237e-4c24-a79a-3ed93b74df03"),
        taken:
          "Workspace name with search and compose icons in one row at the top, sections as quiet text rows on a lighter surface.",
      },
      {
        app: "Obvious",
        screen: "Notes list in a workspace",
        url: mobbin("a65b9010-7f2d-4a52-995c-fdb9d731f9d6"),
        taken: "A named group in the sidebar where people appear, ready before there is a team.",
      },
      {
        app: "Attio",
        screen: "Notes with sidebar",
        url: mobbin("d67ccc67-d517-4af5-bfa2-d0b72eadf5b0"),
        taken: "Inviting people lives at the foot of the sidebar, apart from the sections.",
      },
      {
        app: "Evernote",
        screen: "Note list and open note",
        url: mobbin("5c0c81e7-f20e-473b-b2a3-0c37283e5b74"),
        taken:
          "List rows with a title and a quiet second line. Not taken: the coloured New buttons and recent-notes block, too loud for a crisp base.",
      },
    ],
  },
  {
    letter: "B",
    name: "Quiet rail",
    href: "/shell/b",
    summary:
      "A narrow icon rail and a command bar, leaving the most room for the note. Section names show on hover. On a phone the rail becomes a tab bar with search as its own button.",
    references: [
      linearInbox,
      {
        app: "Linear Mobile",
        screen: "Inbox with the tab bar",
        url: mobbin("58a6ef8a-408a-4ce7-90d5-08033f7c5a47"),
        taken:
          "On a phone, sections in a bottom bar with search as a separate round button, and compose in the top corner.",
      },
      {
        app: "Mistral AI",
        screen: "Chat with the icon rail",
        url: mobbin("beaf7ac9-5987-42f7-9a9d-3f6dc4eba85e"),
        taken: "A rail of section icons with the workspace mark on top and the person at the foot.",
      },
      {
        app: "Google Gemini",
        screen: "Prompt with the icon rail",
        url: mobbin("c1c9efb0-07c7-49ec-a3e4-60b3914a5062"),
        taken:
          "How little chrome a rail leaves around the work. Not taken: icons with no names anywhere; here each has a name for screen readers and a tooltip.",
      },
    ],
  },
];
