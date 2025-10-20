const frenchMarkers = /\b(bonjour|merci|je|j'ai|vous|votre|nous|commande|livraison|reçu|est|pas|une|le|la|les|des|cordialement)\b/gi;
const englishMarkers = /\b(hello|hi|thanks|thank|the|you|your|my|order|delivery|is|not|and|have|please|regards)\b/gi;

export function detectLanguage(text) {
  const french = text.match(frenchMarkers)?.length ?? 0;
  const english = text.match(englishMarkers)?.length ?? 0;
  return french > english ? "fr" : "en";
}

export function readCustomerLine(prompt) {
  const match = prompt.match(/^Customer: (.+?) <([^>]+)>( \(VIP customer\))?$/m);
  return {
    name: match?.[1] ?? "there",
    firstName: (match?.[1] ?? "there").split(" ")[0],
    email: match?.[2]?.toLowerCase() ?? "",
    isVip: Boolean(match?.[3]),
  };
}

export function readField(prompt, label) {
  const match = prompt.match(new RegExp(`^${label}: (.*)$`, "m"));
  return match?.[1]?.trim() ?? "";
}

export function splitTranscript(prompt) {
  const start = prompt.indexOf("Conversation");
  const transcript = prompt.slice(prompt.indexOf("\n", start) + 1).replace(/\n\nWrite the next reply from Oakline\.\s*$/, "");
  return transcript.split("\n\n---\n\n").map((block) => {
    const header = block.slice(0, block.indexOf("\n"));
    return {
      fromCustomer: header.includes("Customer ("),
      text: block.slice(block.indexOf("\n") + 1).trim(),
    };
  });
}

export function latestCustomerMessage(prompt) {
  const messages = splitTranscript(prompt).filter((message) => message.fromCustomer);
  return messages.at(-1)?.text ?? "";
}

export function findOrderNumber(text) {
  return text.match(/\bOAK-\d{5}\b/i)?.[0]?.toUpperCase() ?? null;
}
