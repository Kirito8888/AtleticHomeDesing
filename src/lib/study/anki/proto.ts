// Lector mínimo de Protocol Buffers: Anki guarda así las plantillas y la lista de imágenes en sus mazos nuevos. Puro.
export type Fields = Map<number, Array<number | Uint8Array>>;

export function readProto(b: Uint8Array): Fields {
  const out: Fields = new Map();
  let i = 0;
  const varint = () => {
    let n = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      if (i >= b.length) throw new Error("protobuf cortado");
      const x = b[i++];
      if (shift < 49) n += (x & 0x7f) * 2 ** shift;
      if (x < 0x80) return n;
    }
    throw new Error("protobuf no válido");
  };
  while (i < b.length) {
    const tag = varint();
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    let v: number | Uint8Array;
    if (wire === 0) v = varint();
    else {
      const len = wire === 2 ? varint() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (len < 0 || i + len > b.length) throw new Error("protobuf no válido");
      v = b.subarray(i, i + len);
      i += len;
    }
    out.set(field, [...(out.get(field) ?? []), v]);
  }
  return out;
}

export const protoText = (f: Fields, n: number) => {
  const v = f.get(n)?.at(-1);
  return v instanceof Uint8Array ? new TextDecoder().decode(v) : "";
};
