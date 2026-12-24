export type Order = {
  id: number;
  customer: string;
  status: 'pending' | 'paid' | 'shipped' | 'cancelled';
  total: number;
  createdAt: string;
};

const customers = ['Alice', 'Bob', 'Carla', 'Dmitri', 'Eve', 'Farid', 'Grace', 'Hiro', 'Ines', 'Jon'];
export const statuses: Order['status'][] = ['pending', 'paid', 'shipped', 'cancelled'];

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function makeOrders(count = 240): Order[] {
  const rnd = seeded(42);
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    customer: customers[Math.floor(rnd() * customers.length)],
    status: statuses[Math.floor(rnd() * statuses.length)],
    total: Math.round(rnd() * 50000) / 100,
    createdAt: new Date(Date.UTC(2025, 0, 1) + Math.floor(rnd() * 300) * 86400000).toISOString().slice(0, 10),
  }));
}
