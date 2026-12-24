import { formatTableUrl, parseTableState, readCursorHistory } from './urlState';

describe('urlState', () => {
  it('returns defaults for an empty query string', () => {
    expect(parseTableState('')).toEqual({
      q: '',
      status: '',
      from: '',
      to: '',
      sort: 'id',
      dir: 'asc',
      cursor: null,
      limit: 20,
    });
  });

  it('parses valid query parameters and trims search text', () => {
    expect(
      parseTableState('?q=+carla+&status=pending&from=2025-02-01&to=2025-06-30&sort=total&dir=desc&cursor=abc123&limit=50'),
    ).toEqual({
      q: 'carla',
      status: 'pending',
      from: '2025-02-01',
      to: '2025-06-30',
      sort: 'total',
      dir: 'desc',
      cursor: 'abc123',
      limit: 50,
    });
  });

  it('falls back to defaults for invalid status, dates, sort, dir, or limit', () => {
    expect(
      parseTableState('?status=unknown&from=2025-02-30&to=invalid&sort=banana&dir=sideways&limit=999'),
    ).toEqual({
      q: '',
      status: '',
      from: '',
      to: '',
      sort: 'id',
      dir: 'asc',
      cursor: null,
      limit: 20,
    });
    expect(parseTableState('?limit=0')).toMatchObject({ limit: 20 });
    expect(parseTableState('?limit=abc')).toMatchObject({ limit: 20 });
  });

  it('omits defaults when formatting the URL and preserves pathname/hash', () => {
    expect(
      formatTableUrl(
        { q: '', status: '', from: '', to: '', sort: 'id', dir: 'asc', cursor: null, limit: 20 },
        { pathname: '/orders', hash: '#top' },
      ),
    ).toBe('/orders#top');

    expect(
      formatTableUrl(
        {
          q: 'carla',
          status: 'pending',
          from: '2025-02-01',
          to: '2025-06-30',
          sort: 'total',
          dir: 'desc',
          cursor: 'c2',
          limit: 50,
        },
        { pathname: '/', hash: '' },
      ),
    ).toBe('/?q=carla&status=pending&from=2025-02-01&to=2025-06-30&sort=total&dir=desc&cursor=c2&limit=50');

    expect(
      formatTableUrl(
        { q: '', status: '', from: '', to: '', sort: 'id', dir: 'desc', cursor: null, limit: 20 },
        { pathname: '/', hash: '' },
      ),
    ).toBe('/?sort=id&dir=desc');
  });

  it('reads cursorHistory safely from history state', () => {
    expect(readCursorHistory(null)).toEqual([]);
    expect(readCursorHistory({})).toEqual([]);
    expect(readCursorHistory({ cursorHistory: [null, 'c1', ''] })).toEqual([null, 'c1', null]);
  });
});
