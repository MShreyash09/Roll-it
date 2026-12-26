export function adapt({ v, body }) {
  let id;
  let city;

  if (v === 1) {
    id = body?.customer_id;
    city = body?.billing_city;
  } else if (v === 2) {
    const customer = body?.customer;
    id = customer?.id;
    city = customer?.billing?.city;
  } else {
    return { decision: "review" };
  }

  if (typeof id !== "string" || typeof city !== "string") {
    return { decision: "review" };
  }

  return { decision: "accept", value: { id, city } };
}