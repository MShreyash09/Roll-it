function fieldNames(body) {
  return Object.keys(body).sort();
}

export function adapt({ v, body }) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { decision: 'review' };
  }

  const field = v === 1 ? 'master_branch' : v === 2 ? 'default_branch' : null;
  if (field === null) {
    return { decision: 'review' };
  }

  if (!fieldNames(body).includes(field) &&
      !Object.prototype.hasOwnProperty.call(body, field)) {
    return { decision: 'review' };
  }

  const value = body[field];
  return typeof value === 'string' && value.trim() !== ''
    ? { decision: 'accept', value }
    : { decision: 'review' };
}