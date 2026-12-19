// Fechas de la temporada navideña, siempre en hora de Bogotá.

const getBogotaMonthDay = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const month = Number(parts.find((part) => part.type === 'month')?.value || 0);
  const day = Number(parts.find((part) => part.type === 'day')?.value || 0);
  return { month, day };
};

// Arbolito en Repertorio: del 1 de noviembre al 15 de enero.
export const isTemporadaArbolito = (date = new Date()) => {
  const { month, day } = getBogotaMonthDay(date);
  return month === 11 || month === 12 || (month === 1 && day <= 15);
};

// Podios de fin de año en Inicio: del 1 de diciembre al 1 de enero.
export const isTemporadaPodios = (date = new Date()) => {
  const { month, day } = getBogotaMonthDay(date);
  return month === 12 || (month === 1 && day === 1);
};
