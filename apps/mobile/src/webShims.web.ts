const pending = new WeakMap<FormData, [string, { uri: string; name: string }][]>();
const append = FormData.prototype.append;
FormData.prototype.append = function (this: FormData, key: string, value: any, name?: string) {
  if (value && typeof value === "object" && typeof value.uri === "string") {
    pending.set(this, [...(pending.get(this) ?? []), [key, value]]);
  } else if (name === undefined) append.call(this, key, value);
  else append.call(this, key, value, name);
} as typeof FormData.prototype.append;

const send = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const body = init?.body;
  if (body instanceof FormData && pending.has(body)) {
    for (const [key, file] of pending.get(body)!) append.call(body, key, await (await send(file.uri)).blob(), file.name);
    pending.delete(body);
  }
  return send(input, init);
};
