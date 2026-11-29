import { describe, expect, it } from 'vitest';
import { detectDelimiter, entriesFromCSV, entriesToCSV, parseCSV } from './csv';
import { mergeVaults, normalizeEntry, safeHttpUrl } from './vaultModel';

describe('CSV parsing', () => {
  it('handles quotes, escaped quotes, commas and newlines', () => {
    const rows = parseCSV('a,"b,c","d ""e""",\r\n"multi\nline",x,y,z\n');
    expect(rows).toEqual([
      ['a', 'b,c', 'd "e"', ''],
      ['multi\nline', 'x', 'y', 'z'],
    ]);
  });

  it('imports the Chrome name,url,username,password format', () => {
    const csv = 'name,url,username,password\nGitHub,https://github.com,octo,s3cret\n';
    const [e] = entriesFromCSV(csv);
    expect(e).toMatchObject({ title: 'GitHub', url: 'https://github.com', username: 'octo', password: 's3cret' });
  });

  it('maps headers in any order and falls back to the URL host for the title', () => {
    const csv = 'login_password,login_uri,login_username,name\npw,https://www.example.com/login,me,\n';
    const [e] = entriesFromCSV(csv);
    expect(e).toMatchObject({ title: 'example.com', username: 'me', password: 'pw' });
  });

  it('detects semicolon-separated files', () => {
    const csv = 'Title;User Name;Password;URL;Notes;Category\r\nBank;alice;p;w;"https://bank.test";"a; b";Finance\r\n';
    expect(detectDelimiter(csv)).toBe(';');
    const [e] = entriesFromCSV('Title;User Name;Password;URL;Notes;Category\nBank;alice;p;w;https://bank.test\n');
    expect(e).toMatchObject({ title: 'Bank', username: 'alice', password: 'p' });
  });

  it('detects tab-separated files and ignores header case/spacing', () => {
    const tsv = 'Account Name\tE-mail\tPassword\tWebsite\tGroup\nNetflix\tme@x.com\tpw,with,commas\tnetflix.com\tSocial\n';
    expect(detectDelimiter(tsv)).toBe('\t');
    const [e] = entriesFromCSV(tsv);
    expect(e).toMatchObject({
      title: 'Netflix',
      username: 'me@x.com',
      password: 'pw,with,commas',
      url: 'netflix.com',
      category: 'Social',
    });
  });

  it('imports My Passwords CSV format with labels mapped to categories', () => {
    const csv =
      'title,account,username,password,website,fields,notes,labels,color\n' +
      'Google,Personal,user@gmail.com,p@ss1,google.com,,important,Work,#ff0000\n' +
      'Bank,,user123,secret,https://bank.com,,,Finance,#00ff00\n';
    const entries = entriesFromCSV(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      title: 'Google',
      username: 'user@gmail.com',
      password: 'p@ss1',
      url: 'google.com',
      notes: 'important',
      category: 'Work',
    });
    expect(entries[1]).toMatchObject({
      title: 'Bank',
      username: 'user123',
      password: 'secret',
      url: 'https://bank.com',
      category: 'Finance',
    });
  });

  it('assumes name,url,username,password when there is no header', () => {
    const [e] = entriesFromCSV('Bank,https://bank.test,alice,pa55\n');
    expect(e).toMatchObject({ title: 'Bank', username: 'alice', password: 'pa55' });
  });

  it('exports entries to standard RFC 4180 CSV with quotes escaping', () => {
    const entries = [
      normalizeEntry({
        title: 'Work, "Secret" Site',
        username: 'user@work.com',
        password: 'p,w"1\n2',
        url: 'https://work.com',
        category: 'Work',
        notes: 'Multi\nline note',
      }),
    ];
    const csv = entriesToCSV(entries);
    expect(csv).toContain('title,username,password,url,category,notes');
    expect(csv).toContain('"Work, ""Secret"" Site",user@work.com,"p,w""1\n2",https://work.com,Work,"Multi\nline note"');

    // Round-trip check
    const imported = entriesFromCSV(csv);
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      title: 'Work, "Secret" Site',
      username: 'user@work.com',
      password: 'p,w"1\n2',
      url: 'https://work.com',
      category: 'Work',
      notes: 'Multi\nline note',
    });
  });
});

describe('merge', () => {
  it('keeps the newest copy and skips duplicates', () => {
    const a = normalizeEntry({ id: '1', title: 'A', password: 'x', updatedAt: 1 });
    const a2 = { ...a, password: 'y', updatedAt: 2 };
    const dup = normalizeEntry({ id: '9', title: 'A', password: 'y' });
    const b = normalizeEntry({ id: '2', title: 'B', password: 'z' });
    const r = mergeVaults({ entries: [a], categories: [] }, { entries: [a2, dup, b], categories: ['Games'] });
    expect(r).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(r.data.entries.find((e) => e.id === '1')?.password).toBe('y');
    expect(r.data.categories).toEqual(['Games']);
  });

  it('enriches existing entries with fallback category when incoming has a specific category', () => {
    const existing = normalizeEntry({ id: '1', title: 'Netflix', username: 'me', password: 'pw', category: 'Personal' });
    const incoming = normalizeEntry({ title: 'Netflix', username: 'me', password: 'pw', category: 'Entertainment', url: 'netflix.com' });
    const res = mergeVaults({ entries: [existing], categories: [] }, { entries: [incoming], categories: [] });
    expect(res.updated).toBe(1);
    expect(res.data.entries[0].category).toBe('Entertainment');
    expect(res.data.entries[0].url).toBe('netflix.com');
    expect(res.data.categories).toContain('Entertainment');
  });
});

describe('safeHttpUrl', () => {
  it('only allows http(s)', () => {
    expect(safeHttpUrl('example.com')).toBe('https://example.com/');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('')).toBeNull();
  });
});
