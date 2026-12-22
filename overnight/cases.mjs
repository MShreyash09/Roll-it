export function cases(kind, n) {
  const lengths = [1, 2, 31, 32, 33, 63, 64, 65, 127, 128, 129, 254, 255, 256];
  const size = lengths[n % lengths.length];
  const digit = n.toString(36);
  const text = (digit + 'é中\\/"\t\n').repeat(size).slice(0, size);
  const id = String(n).padStart(size, '0');
  const github = kind === 'github';

  function body(v) {
    let metadata = { worker: n };
    for (let depth = n % 5; depth > 0; depth--) metadata = { nested: metadata };
    if (github) {
      return {
        metadata,
        master_branch: v === 1 ? text : 'stale-master',
        default_branch: v === 2 ? text : 'stale-default',
      };
    }
    return {
      metadata,
      customer_id: v === 1 ? id : 'stale-id',
      billing_city: v === 1 ? text : 'stale-city',
      shipping_city: 'shipping-decoy',
      customer: {
        id: v === 2 ? id : 'stale-nested-id',
        billing: { city: v === 2 ? text : 'stale-nested-city' },
        shipping: { city: 'nested-shipping-decoy' },
      },
    };
  }

  const accept = (phase, v) => ({
    phase, input: { v, body: body(v) },
    expected: { decision: 'accept', value: github ? text : { id, city: text } },
  });
  const review = (v, body) => ({
    phase: 'review', input: { v, body }, expected: { decision: 'review' },
  });

  const wrongType = body(1);
  wrongType[github ? 'master_branch' : 'customer_id'] = n;
  const missing = body(2);
  if (github) delete missing.default_branch;
  else delete missing.customer.billing.city;

  return [
    accept('baseline', 1), accept('upgrade', 2), accept('rollback', 1),
    review(3, body(2)), review(1, wrongType), review(2, missing),
  ];
}