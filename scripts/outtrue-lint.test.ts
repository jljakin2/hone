// @vitest-environment node
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Linted as text under a path that does not exist, so the bad component never
// sits in the tree that `pnpm lint` reads.
const filePath = join(root, "src/components/lint-fixture.tsx");

async function findings(code: string) {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((message) => message.ruleId);
}

describe("pnpm lint runs Outtrue's recommended rules", () => {
  it("refuses a hardcoded length and an icon-only button with no label", async () => {
    const rules = await findings(`import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Close({ onClose }: { onClose: () => void }) {
  return (
    <div className="mt-[16px]">
      <Button size="icon" onClick={onClose}>
        <XIcon />
      </Button>
    </div>
  );
}
`);

    expect(rules).toContain("outtrue/no-raw-values");
    expect(rules).toContain("outtrue/icon-button-label");
  });

  it("passes the same component written with a scale step and a label", async () => {
    const rules = await findings(`import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Close({ onClose }: { onClose: () => void }) {
  return (
    <div className="mt-4">
      <Button size="icon" aria-label="Close" onClick={onClose}>
        <XIcon />
      </Button>
    </div>
  );
}
`);

    expect(rules).toEqual([]);
  });
});
