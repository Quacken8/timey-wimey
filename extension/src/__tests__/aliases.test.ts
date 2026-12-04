import { resolveWorkspaceAlias, workspaceBasename } from "../aliases";

describe("workspaceBasename", () => {
  it("returns the last segment without trailing separators", () => {
    expect(workspaceBasename("/home/ondra/code/alpha/")).toBe("alpha");
    expect(workspaceBasename("C:\\Users\\ondra\\beta\\")).toBe("beta");
  });
});

describe("resolveWorkspaceAlias", () => {
  it("resolves an exact full-path key", () => {
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha", {
        "/home/ondra/code/alpha": "sonda",
      })
    ).toBe("sonda");
  });

  it("resolves a basename key", () => {
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha", { alpha: "sonda" })
    ).toBe("sonda");
  });

  it("prefers the exact path over the basename when both are present", () => {
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha", {
        alpha: "by-basename",
        "/home/ondra/code/alpha": "by-path",
      })
    ).toBe("by-path");
  });

  it("returns undefined when nothing matches", () => {
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha", { beta: "other" })
    ).toBeUndefined();
  });

  it("ignores trailing slashes on path keys and workspace paths", () => {
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha", {
        "/home/ondra/code/alpha/": "sonda",
      })
    ).toBe("sonda");
    expect(
      resolveWorkspaceAlias("/home/ondra/code/alpha/", {
        "/home/ondra/code/alpha": "sonda",
      })
    ).toBe("sonda");
  });

  it("handles Windows-style path input", () => {
    expect(
      resolveWorkspaceAlias("C:\\Users\\ondra\\beta\\", {
        "C:\\Users\\ondra\\beta": "beta-project",
      })
    ).toBe("beta-project");
    expect(
      resolveWorkspaceAlias("C:\\Users\\ondra\\beta", { beta: "beta-project" })
    ).toBe("beta-project");
  });

  it("returns undefined for an empty workspace", () => {
    expect(resolveWorkspaceAlias("", { "": "empty" })).toBeUndefined();
  });
});
