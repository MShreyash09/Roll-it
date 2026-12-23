export function readSites(call) {
  const sites = [];
  const up = p => { while (p.parentPath?.isParenthesizedExpression()) { p = p.parentPath; } return p; };
  const key = (p, computed) => {
    if (!computed && p.isIdentifier()) return p.node.name;
    return p.isStringLiteral() ? p.node.value : null;
  };
  const member = p => p?.isMemberExpression() || p?.isOptionalMemberExpression();
  const add = (p, computed) => {
    const field = key(p, computed), loc = p.node.loc?.start;
    if (field === null || !loc) return false;
    sites.push({ field, line: loc.line, column: loc.column });
    return true;
  };
  const binding = id => {
    const b = id.scope.getBinding(id.node.name);
    return b?.identifier === id.node && b.constant && !b.constantViolations.length ? b : null;
  };
  const init = p => {
    p = up(p);
    const d = p.parentPath;
    return p.key === "init" && d.isVariableDeclarator() &&
      ["const","let","var"].includes(d.parentPath.node.kind) ? d : null;
  };
  const awaited = p => up(p).parentPath?.isAwaitExpression() ? up(p).parentPath : null;
  const read = obj => {
    obj = up(obj);
    const m = obj.parentPath;
    if (!member(m) || obj.key !== "object") return false;
    let p = up(m), q = p.parentPath;
    if ((p.key === "callee" && (q?.isCallExpression() || q?.isOptionalCallExpression())) ||
        (p.key === "tag" && q?.isTaggedTemplateExpression())) return false;
    while (q && ((member(q) && p.key === "object") || q.isArrayPattern() ||
        q.isObjectPattern() || q.isRestElement() || (q.isAssignmentPattern() && p.key === "left") ||
        (q.isObjectProperty() && p.key === "value" && q.parentPath.isObjectPattern()))) {
      p = up(q); q = p.parentPath;
    }
    if (q?.isUpdateExpression() || q?.isUnaryExpression({ operator: "delete" }) ||
        (p.key === "left" && (q?.isAssignmentExpression() || q?.isForInStatement() ||
        q?.isForOfStatement()))) return false;
    return add(m.get("property"), m.node.computed);
  };
  let parsed = false;
  const json = a => {
    if (parsed) return false;
    parsed = true;
    const d = init(a);
    if (!d) return read(a);
    const id = d.get("id");
    if (id.isIdentifier()) return binding(id)?.referencePaths.every(read);
    return id.isObjectPattern() && id.get("properties").every(p => p.isObjectProperty() &&
      p.get("value").isIdentifier() && binding(p.get("value")) && add(p.get("key"), p.node.computed));
  };
  if (!call.isCallExpression() || !call.get("callee").isIdentifier({ name: "fetch" }) ||
      call.scope.getBinding("fetch")) return null;
  const a = awaited(call), id = a && init(a)?.get("id");
  if (!id?.isIdentifier() || !binding(id)?.referencePaths.every(r => {
    const m = r.parentPath, c = m.parentPath;
    if (r.key !== "object" || !m.isMemberExpression()) return false;
    const name = key(m.get("property"), m.node.computed);
    if (name === "headers") return m.key === "object" && c.isMemberExpression() &&
      key(c.get("property"), c.node.computed) === "get" && c.key === "callee" && c.parentPath.isCallExpression();
    const a = name === "json" && m.key === "callee" && c.isCallExpression() && !c.node.arguments.length && awaited(c);
    return a && json(a);
  })) return null;
  if (!sites.length) return null;
  return sites.sort((a, b) => a.line - b.line || a.column - b.column).map(({ field, line }) => ({ field, line }));
}