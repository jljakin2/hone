"use client";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import { Input } from "@/components/ui/input";
import { sourceMax } from "@/lib/notes/note-input";

/**
 * A note's source, typed freely, with the sources the writer has given other
 * notes offered as they type, so one already used is picked rather than
 * typed again. Only the writer's own sources are offered.
 */
export function SourceField({
  value,
  sources,
  onChange,
}: {
  value: string;
  /** The workspace's sources, each once. */
  sources: string[];
  onChange: (value: string) => void;
}) {
  // The note's own source needs no suggesting.
  const others = sources.filter((source) => source.toLowerCase() !== value.trim().toLowerCase());

  return (
    <Autocomplete
      items={others}
      value={value}
      onValueChange={(next, details) => {
        // Only typing or picking a suggestion changes the source; Escape just closes the list.
        if (details.reason === "input-change" || details.reason === "item-press") onChange(next);
      }}
      openOnInputClick
    >
      <AutocompleteInput
        render={<Input variant="inline" />}
        aria-label="Source"
        placeholder="Add a source"
        maxLength={sourceMax}
      />
      <AutocompleteContent>
        <AutocompleteList aria-label="Sources used before">
          {(source: string) => (
            <AutocompleteItem key={source} value={source}>
              <span className="min-w-0 truncate">{source}</span>
            </AutocompleteItem>
          )}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  );
}
