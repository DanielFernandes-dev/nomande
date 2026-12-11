// Gravação conferida: só considera o destino válido depois de reler e comparar
// com o objeto esperado. Em caso de divergência, restaura o valor anterior.

export function writeVerified(key, serialized, deserialize, expected, message) {
  const previous = localStorage.getItem(key);
  localStorage.setItem(key, serialized);

  const stored = deserialize(localStorage.getItem(key));
  if (JSON.stringify(stored) !== JSON.stringify(expected)) {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
    throw new Error(message);
  }

  return stored;
}
