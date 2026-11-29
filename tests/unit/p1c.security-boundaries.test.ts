import fs from "node:fs";
import path from "node:path";

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("P1-C Phase 3: Security, Persistence & Pillar Boundary Audit", () => {
  const root = process.cwd();
  const frontendFiles = collectTsFiles(path.join(root, "src", "frontend"));
  const appFiles = collectTsFiles(path.join(root, "src", "app"));
  const p1cBackendFiles = [
    path.join(root, "src/backend/services/routine-context.service.ts"),
    path.join(root, "src/backend/services/routine-rules.service.ts"),
    path.join(root, "src/backend/services/daily-routine.service.ts"),
  ];

  it("isolates browser storage solely to Redux localStorage persistence (zero cookies/sessionStorage/indexedDB)", () => {
    for (const file of [...frontendFiles, ...appFiles]) {
      const normalized = file.replace(/\\/g, "/");
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/sessionStorage|document\.cookie|indexedDB/);

      if (normalized.endsWith("/src/frontend/store/persistence.ts")) {
        expect(content).toContain("breathewise.mvp.state.v1");
        const codeOnly = content.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
        expect(codeOnly).not.toMatch(
          /apiKey|secret|credential|bearer|authorization|GEMINI|DATAGOV|GEONAMES/i
        );
      } else {
        expect(content).not.toMatch(/localStorage/);
      }
    }
  });

  it("contains zero @/backend imports inside src/frontend components, hooks, or services", () => {
    for (const file of frontendFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/@\/backend\//);
    }
  });

  it("contains zero Gemini SDK/API or Google Routes API references anywhere in P1-C modules", () => {
    for (const file of [...frontendFiles, ...p1cBackendFiles]) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(
        /@google\/genai|generativelanguage\.googleapis|routes\.googleapis|computeRoutes/
      );
    }
  });

  it("contains zero indoor window/purifier rules or unsupported mask-specific wording in P1-C engine", () => {
    for (const file of p1cBackendFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(
        /particulate mask|particulate protection|outdoor-indoor-window-note|ventilationPreference|hasAirPurifier|windows closed/i
      );
    }
  });
});
