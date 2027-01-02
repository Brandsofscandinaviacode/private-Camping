// Short address for the printed guides: /2001 goes straight to that machine
// or shower, same as /services/go/2001. Anything but a known code is a 404.
export { default } from "../services/go/[code]/page";

export const dynamic = "force-dynamic";
