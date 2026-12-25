import { isScalar, parse as parseYaml, parseDocument } from 'yaml';
const OPEN = /^\uFEFF?---\r?\n/;
/** Splits a leading `---` YAML block from the Markdown body without rewriting either. */
export function parseFrontmatter(raw) {
    const open = OPEN.exec(raw);
    if (!open) {
        return { data: null, body: raw, raw, hasFrontmatter: false };
    }
    const afterOpen = raw.slice(open[0].length);
    const close = /^---[ \t]*(?:\r?\n|$)/m.exec(afterOpen);
    if (!close) {
        return {
            data: null,
            body: raw,
            raw,
            hasFrontmatter: true,
            error: 'Frontmatter block is not closed by a "---" line',
        };
    }
    const yamlText = afterOpen.slice(0, close.index);
    const body = afterOpen.slice(close.index + close[0].length);
    let parsed;
    try {
        parsed = parseYaml(yamlText);
    }
    catch (error) {
        return {
            data: null,
            body,
            raw,
            hasFrontmatter: true,
            error: `Invalid YAML frontmatter: ${error.message}`,
        };
    }
    if (parsed === null || parsed === undefined) {
        return { data: {}, body, raw, hasFrontmatter: true };
    }
    if (!isRecord(parsed)) {
        return {
            data: null,
            body,
            raw,
            hasFrontmatter: true,
            error: 'Frontmatter must be a YAML mapping',
        };
    }
    return { data: parsed, body, raw, hasFrontmatter: true };
}
export function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function getString(record, key) {
    const value = record[key];
    return typeof value === 'string' && value.trim() !== '' ? value : null;
}
/** The text around the frontmatter YAML of a record, which `raw` equals when joined. */
export function splitFrontmatter(raw) {
    const open = OPEN.exec(raw);
    const afterOpen = open ? raw.slice(open[0].length) : '';
    const close = open ? /^---[ \t]*(?:\r?\n|$)/m.exec(afterOpen) : null;
    if (!open || !close)
        throw new Error('File has no closed frontmatter block');
    return { open: open[0], yaml: afterOpen.slice(0, close.index), rest: afterOpen.slice(close.index) };
}
/** Applies `edit` to the frontmatter YAML, keeping its comments and the body unchanged. */
export function editFrontmatter(raw, edit) {
    const { open, yaml, rest } = splitFrontmatter(raw);
    const document = parseDocument(yaml);
    if (document.errors.length > 0)
        throw new Error(`Invalid YAML frontmatter: ${document.errors[0]?.message}`);
    edit(document);
    return `${open}${String(document)}${rest}`;
}
/** Sets `grind.updated_at`, leaving every other byte as it was when the field already exists. */
export function stampUpdatedAt(raw, timestamp) {
    const { open, yaml, rest } = splitFrontmatter(raw);
    const node = parseDocument(yaml).getIn(['grind', 'updated_at'], true);
    if (isScalar(node) && node.source && node.range) {
        return `${open}${yaml.slice(0, node.range[0])}${timestamp}${yaml.slice(node.range[1])}${rest}`;
    }
    return editFrontmatter(raw, (document) => document.setIn(['grind', 'updated_at'], timestamp));
}
//# sourceMappingURL=frontmatter.js.map