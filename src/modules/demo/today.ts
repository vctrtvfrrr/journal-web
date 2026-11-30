import { days } from "./agenda";

const [time, title] = days[0].events[1];

export const nextEvent = { text: `${time} ${title}`, label: `${title} at ${time}` };
