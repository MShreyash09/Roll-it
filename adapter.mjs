export function adapt({ v, body }) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { decision: 'review' };
  }

  let key;
  switch (v) {
    case 1:
      key = 'master_branch';
      break;
    case 2:
      key = 'default_branch';
      break;
    default:
      return { decision: 'review' };
  }

  if (!Object.hasOwn(body, key)) {
    return { decision: 'review' };
  }

  const value = body[key];
  if (typeof value !== 'string' || value.trim() === '') {
    return { decision: 'review' };
  }

  return { decision: 'accept', value };
}