# 0065: Actions feel alive

The owner asked for "delightful animations to actions taken". Motion only: no plants, no new colour.

- **Chosen:** the page changes at once, and motion is laid over it. What leaves flies as a small copy of its title to where it went (the bar's Undo, a toast, its place in the sidebar); what comes flies from the press; the rest close up. 200ms, transform and opacity, tokens in `globals.css`, all in `lib/motion.ts`.
- **The copy** is inert, hidden from screen readers and drawn by CSS, and the real row is already gone, so nothing on its way out can be pressed, focused or read.
- **Only for a change the writer made with a pointer.** Loading, searching, sorting, turning a page and anything done by a key move nothing. With motion turned down, what comes fades in and nothing travels.
- **An essay done** is the one big moment: "Done", Hone's own word on its own ground, with the logo's pass drawn behind it, then off to the bar. About 1.5 seconds, only once the save has landed. Presses go through it, and any press, key or scroll ends it. The amber is never on the writer's words. Its word is 3rem, outside the type roles: the full pass needs 40px.
- **Where a list of links is not on the page** (Not linked yet, a phone) an added suggestion goes to what stands for it: the bar's line, or the button that opens the details.
- **From (Mobbin):** [Asana, marking complete](https://mobbin.com/flows/d73bcc97-f60a-426f-a4ad-da6eb24ecd9b): one short moment that blocks nothing; not its creature or rainbow. [Todoist, completing a task](https://mobbin.com/flows/e2b98381-2e4a-4305-af45-f6e073d57a7d): the quiet toast with Undo; not its confetti or points.
- **Rejected:** view transitions, which hold presses while they run; a motion library; keeping a row in the list until it has faded; motion of Home's own (0055; a note deleted from its cards goes as from any list) or on the graph.
