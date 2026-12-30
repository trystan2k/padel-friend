/** The share sheet, else the clipboard. Closing the sheet is a choice, not a failure. */
export async function shareLink(
  url: string,
  platform: { share?: Navigator['share']; clipboard?: Pick<Clipboard, 'writeText'> },
  title?: string
) {
  if (platform.share) {
    try {
      await platform.share({ url, ...(title && { title }) });
      return 'shared' as const;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'dismissed' as const;
      if (!platform.clipboard) throw error;
    }
  }
  if (!platform.clipboard) throw new Error('SHARE_UNAVAILABLE');
  await platform.clipboard.writeText(url);
  return 'copied' as const;
}
