import { describe, test, expect } from 'vitest';
import { parseCSV } from '../index.js';

describe('parseCSV', () => {
  test('should parse simple CSV correctly', () => {
    const csv = 'name,age\nJohn,25\nJane,30';
    const result = parseCSV(csv);
    expect(result).toEqual([
      { name: 'John', age: '25' },
      { name: 'Jane', age: '30' },
    ]);
  });

  test('should handle quoted values', () => {
    const csv = 'name,message\nJohn,"Hello, world"\nJane,"Hi there"';
    const result = parseCSV(csv);
    expect(result).toEqual([
      { name: 'John', message: 'Hello, world' },
      { name: 'Jane', message: 'Hi there' },
    ]);
  });

  test('should return empty array for empty CSV', () => {
    const csv = '';
    const result = parseCSV(csv);
    expect(result).toEqual([]);
  });

  test('should skip empty rows', () => {
    const csv = 'name,age\nJohn,25\n\nJane,30';
    const result = parseCSV(csv);
    expect(result).toEqual([
      { name: 'John', age: '25' },
      { name: 'Jane', age: '30' },
    ]);
  });
});

// Tests for httpGet are skipped due to ESM mocking limitations
