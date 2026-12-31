import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { requireAuthenticatedClient } from '../auth/auth.server';
import {
  classifyCommandResult,
  emitDiagnostic,
  traceOperation
} from '../../lib/diagnostics.server';
import {
  matchResultActionError,
  matchResultCommandError,
  parseOfficialResultFacts,
  parseResultProposals,
  parseResultCommandReceipt,
  parseResultSubmission,
  type MatchResultResponse,
  type ResultCommandResponse,
  type ResultCommandReceipt,
  type ResultOfficialFact,
  type ResultProposal,
  type ResultSubmission
} from './match-result-model';
import {
  validateCorrectMatchEventResult,
  validateGetMatchEventResultProposals,
  validateGetMatchEventOfficialResults,
  validatePreviewMatchResultLevel,
  validateReviewMatchEventResult,
  validateSubmitMatchEventResult
} from './match-result.validators';
import { recordManualRatingFailure } from '../result-repairs/job-diagnostics.server';
import { localMatchInstant } from './match-time';
import { parseResultLevelEstimate, type ResultLevelEstimate } from './result-level-estimate';

async function resultClient() {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { client } = await requireAuthenticatedClient();
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims?.sub || data.claims.is_anonymous === true)
    throw new Error('UNAUTHENTICATED');
  return client;
}

/** Adds the instant of the entered local time, read in the match's own timezone. */
async function playedInstant(
  client: Awaited<ReturnType<typeof resultClient>>,
  eventId: string,
  played: { local: string; offset_seconds: number }
) {
  const { data: event, error } = await client
    .from('match_events')
    .select('timezone')
    .eq('id', eventId)
    .maybeSingle();
  if (error || !event) return 'not_found' as const;
  try {
    const instant = localMatchInstant(
      played.local.slice(0, 10),
      played.local.slice(11),
      event.timezone,
      played.offset_seconds
    ).instant.toISOString();
    return { ...played, instant };
  } catch {
    return 'invalid_played_at' as const;
  }
}

export const getMatchEventResultProposals = createServerFn({ method: 'GET' })
  .validator(validateGetMatchEventResultProposals)
  .handler(async ({ data }): Promise<MatchResultResponse<ResultProposal[]>> => {
    const client = await resultClient();
    const { data: result, error } = await client.rpc('get_match_event_result_proposals', {
      p_match_event_id: data.event_id
    });
    if (error) return matchResultActionError(error);
    const value = parseResultProposals(result);
    return value
      ? { status: 'ok', value, replayed: false }
      : { status: 'error', code: 'unavailable' };
  });

export const getMatchEventOfficialResults = createServerFn({ method: 'GET' })
  .validator(validateGetMatchEventOfficialResults)
  .handler(async ({ data }): Promise<MatchResultResponse<ResultOfficialFact[]>> => {
    const client = await resultClient();
    const { data: result, error } = await client.rpc('get_match_event_official_results', {
      p_match_event_id: data.event_id
    });
    if (error) return matchResultActionError(error);
    const value = parseOfficialResultFacts(result, data.event_id);
    return value
      ? { status: 'ok', value, replayed: false }
      : { status: 'error', code: 'unavailable' };
  });

export const submitMatchEventResult = createServerFn({ method: 'POST' })
  .validator(validateSubmitMatchEventResult)
  .handler(async ({ data }): Promise<MatchResultResponse<ResultSubmission>> => {
    const client = await resultClient();
    const playedLocal = await playedInstant(client, data.event_id, data.played_local);
    if (typeof playedLocal === 'string') return { status: 'error', code: playedLocal };
    return traceOperation('result.submit', classifyCommandResult, async () => {
      const { data: result, error } = await client.rpc('submit_match_event_result', {
        p_match_event_id: data.event_id,
        p_group_number: data.group_number,
        p_teams: data.teams,
        p_sets: data.sets,
        p_played_local: playedLocal,
        p_court_label: data.court_label ?? undefined,
        p_request_id: data.request_id
      });
      return error
        ? matchResultActionError(error)
        : (parseResultSubmission(result) ?? { status: 'error', code: 'unavailable' });
    });
  });

export const previewMatchResultLevel = createServerFn({ method: 'POST' })
  .validator(validatePreviewMatchResultLevel)
  .handler(async ({ data }): Promise<MatchResultResponse<ResultLevelEstimate>> => {
    const client = await resultClient();
    const playedLocal = await playedInstant(client, data.event_id, data.played_local);
    if (typeof playedLocal === 'string') return { status: 'error', code: playedLocal };
    const { data: result, error } = await client.rpc('preview_match_result_level', {
      p_match_event_id: data.event_id,
      p_group_number: data.group_number,
      p_teams: data.teams,
      p_sets: data.sets,
      p_played_local: playedLocal,
      p_court_label: data.court_label ?? undefined
    });
    if (error) return matchResultActionError(error);
    const value = parseResultLevelEstimate(result);
    return value
      ? { status: 'ok', value, replayed: false }
      : { status: 'error', code: 'unavailable' };
  });

export const reviewMatchEventResult = createServerFn({ method: 'POST' })
  .validator(validateReviewMatchEventResult)
  .handler(async ({ data }): Promise<ResultCommandResponse<ResultCommandReceipt>> => {
    const client = await resultClient();
    return traceOperation(
      'result.review',
      classifyCommandResult,
      async (): Promise<ResultCommandResponse<ResultCommandReceipt>> => {
        const { data: result, error } = await client.rpc('review_match_event_result', {
          p_proposal_id: data.proposal_id,
          p_expected_version: data.expected_version,
          p_decision: data.decision,
          p_reason_code: data.reason_code ?? undefined,
          p_reason_note: data.reason_note ?? undefined,
          p_request_id: data.request_id
        });
        if (error) {
          await recordManualRatingFailure(error, data.proposal_id, data.request_id);
          return matchResultCommandError(error);
        }
        const parsed = parseResultCommandReceipt(result);
        if (!parsed) return { status: 'error', code: 'unavailable' };
        if (
          parsed.status === 'ok' &&
          (parsed.value.proposal_id !== data.proposal_id ||
            parsed.value.request_id !== data.request_id)
        )
          return { status: 'error', code: 'unavailable' };
        // A review can remain pending: only a committed receipt proves finality.
        if (
          parsed.status === 'ok' &&
          parsed.value.status === 'disputed' &&
          data.decision === 'reject'
        )
          emitDiagnostic('result.reject', 'success', { reference: parsed.value.proposal_id });
        if (
          (parsed.status === 'ok' && parsed.value.status === 'confirmed') ||
          (parsed.status === 'conflict' && parsed.current_status === 'confirmed')
        )
          emitDiagnostic('result.confirm', 'success', { reference: data.proposal_id });
        return parsed;
      },
      { decision: data.decision }
    );
  });

export const correctMatchEventResult = createServerFn({ method: 'POST' })
  .validator(validateCorrectMatchEventResult)
  .handler(async ({ data }): Promise<ResultCommandResponse<ResultCommandReceipt>> => {
    const client = await resultClient();
    // Read through the same authorized private seam before using the event
    // timezone. This also prevents an event/proposal mismatch from exposing data.
    const { data: proposals, error: proposalError } = await client.rpc(
      'get_match_event_result_proposals',
      { p_match_event_id: data.event_id }
    );
    if (proposalError) return matchResultCommandError(proposalError);
    const current = parseResultProposals(proposals);
    if (!current) return { status: 'error', code: 'unavailable' };
    if (!current.some((proposal) => proposal.proposal_id === data.proposal_id))
      return { status: 'error', code: 'not_found' };

    const { data: event, error: eventError } = await client
      .from('match_events')
      .select('timezone')
      .eq('id', data.event_id)
      .maybeSingle();
    if (eventError || !event) return { status: 'error', code: 'not_found' };
    let instant: string;
    try {
      instant = localMatchInstant(
        data.played_local.local.slice(0, 10),
        data.played_local.local.slice(11),
        event.timezone,
        data.played_local.offset_seconds
      ).instant.toISOString();
    } catch {
      return { status: 'error', code: 'invalid_played_at' };
    }
    const { data: result, error } = await client.rpc('correct_match_event_result', {
      p_proposal_id: data.proposal_id,
      p_expected_version: data.expected_version,
      p_teams: data.teams,
      p_sets: data.sets,
      p_played_local: { ...data.played_local, instant },
      p_court_label: data.court_label ?? undefined,
      p_request_id: data.request_id
    });
    if (error) return matchResultCommandError(error);
    const parsed = parseResultCommandReceipt(result);
    if (!parsed) return { status: 'error', code: 'unavailable' };
    if (
      parsed.status === 'ok' &&
      (parsed.value.proposal_id !== data.proposal_id || parsed.value.request_id !== data.request_id)
    )
      return { status: 'error', code: 'unavailable' };
    return parsed;
  });
