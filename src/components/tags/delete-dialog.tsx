"use client";

import { deleteLine } from "@/components/tags/words";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { CountedTag } from "@/lib/tags/queries";

/** Asks before a tag is deleted, and says what goes with it. */
export function DeleteDialog({ tag, onClose, onConfirm }: { tag: CountedTag | null; onClose: () => void; onConfirm: (tag: CountedTag) => void }) {
  return (
    <AlertDialog
      open={tag !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {tag && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <span className="block text-balance wrap-anywhere">Delete “{tag.name}”?</span>
            </AlertDialogTitle>
            <AlertDialogDescription>{deleteLine(tag)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onConfirm(tag)}>
              Delete tag
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
