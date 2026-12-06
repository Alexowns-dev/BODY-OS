/**
 * Web-Vorschau: kein Schlüsselbund – der Schlüssel lebt nur im Arbeitsspeicher
 * und ist nach dem Neuladen weg. Bewusst nicht in localStorage.
 */
let memory: string | null = null;

export async function getApiKey(): Promise<string | null> {
  return memory;
}

export async function setApiKey(key: string): Promise<void> {
  memory = key;
}

export async function deleteApiKey(): Promise<void> {
  memory = null;
}
