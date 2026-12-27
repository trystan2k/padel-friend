// What a server that has Web Push turned off answers, rewritten to what an enabled one answers.
// The server function wire format lists an object's keys, then its value nodes.

const REFUSED =
  /"k":\["ok","code"\],"v":\[\{"t":2,"s":3\},\{"t":1,"s":"unavailable"\}\]/;
const UNKNOWN_DEVICE =
  /("k":\["ok","current","retiredReason","otherDevices"\],"v":\[\{"t":2,"s":2\},\{"t":1,"s":)"none"/;
const ENDPOINT = /https:\/\/updates\.push\.services\.mozilla\.com\/wpush\/v2\/[0-9a-f-]+/;

/**
 * Follows one page's device registration. Only a registration refused as `unavailable` is
 * rewritten to a success, and then the device check for that same endpoint, which the server does
 * not know, to "active". Every other response comes back as it was.
 */
export function refusedRegistration() {
  let refused: string | undefined;
  return (sent: string, received: string) => {
    const endpoint = ENDPOINT.exec(sent)?.[0];
    if (REFUSED.test(received)) {
      refused = endpoint;
      return received.replace(REFUSED, '"k":["ok"],"v":[{"t":2,"s":2}]');
    }
    if (refused && endpoint === refused) return received.replace(UNKNOWN_DEVICE, '$1"active"');
    return received;
  };
}
