// The tools the model gets for one run. It wraps the site's MCP tools and narrows them: the repository is fixed by
// the page and is no argument the model can set, only releases inside the chosen range open, and what a tool returns
// goes on record. `submit_brief` is how the model answers. It runs in the page, checks the brief against the schema
// and each quote against the record, and tells the model what to repair.

import { isToolError, toolError } from '@tensorpass/aiconnect';
import type { JsonSchema, ToolCallOptions, ToolDefinition, ToolListOptions, ToolSource } from '@tensorpass/aiconnect';
import { z } from 'zod';
import { briefSchema, sourceTextSchema } from '../../shared/contract.ts';
import type { Brief, Finding, ReleaseRange } from '../../shared/contract.ts';
import { Evidence } from './evidence.ts';
import type { Check } from './evidence.ts';

export const SUBMIT = 'submit_brief';
const LIST = 'list_releases';
const FORWARDED = ['read_release', 'search_issues', 'read_issue'];
// A brief whose quotes still fail after this many repairs is shown with those findings marked, not refused again.
export const MAX_REPAIRS = 2;

export interface CheckedFinding extends Finding {
  check: Check;
}

export interface CheckedBrief extends Omit<Brief, 'findings'> {
  findings: CheckedFinding[];
}

export interface Coverage {
  releases: number;
  opened: number;
  complete: number;
}

const submitDefinition: ToolDefinition = {
  name: SUBMIT,
  description: 'Hands in the finished brief. Call it once, after reading. If a quote is not found in its source the '
    + 'brief comes back with the reason: copy the passage again exactly, or drop the finding.',
  inputSchema: z.toJSONSchema(briefSchema) as JsonSchema,
};

const listDefinition: ToolDefinition = {
  name: LIST,
  description: 'Lists the releases of this upgrade, newest first, with each tag and the length of its notes.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
};

// The tool as the model sees it, without the repository.
function withoutRepo(tool: ToolDefinition): ToolDefinition {
  const { properties = {}, required = [], ...schema } = tool.inputSchema as {
    properties?: Record<string, unknown>; required?: string[];
  };
  const { repo: _repo, ...others } = properties;
  return { ...tool,
    inputSchema: { ...schema, properties: others, required: required.filter((name) => name !== 'repo') } };
}

export class BriefTools implements ToolSource {
  readonly evidence = new Evidence();
  accepted: CheckedBrief | null = null;
  private repairs = 0;
  private readonly server: ToolSource;
  private readonly range: ReleaseRange;
  private readonly onAccepted: (brief: CheckedBrief) => void;

  constructor(server: ToolSource, range: ReleaseRange, onAccepted: (brief: CheckedBrief) => void = () => {}) {
    this.server = server;
    this.range = range;
    this.onAccepted = onAccepted;
  }

  async listTools(options?: ToolListOptions): Promise<ToolDefinition[]> {
    const offered = await this.server.listTools(options);
    const forwarded = offered.filter((tool) => FORWARDED.includes(tool.name)).map(withoutRepo);
    return [listDefinition, ...forwarded, submitDefinition];
  }

  async callTool(name: string, args: Record<string, unknown>, options?: ToolCallOptions) {
    if (name === LIST) {
      const { releases, warnings } = this.range;
      return JSON.stringify({ warnings,
        releases: releases.map(({ tag, publishedAt, characters }) => ({ tag, publishedAt, characters })) });
    }
    if (name === SUBMIT) {
      return this.submit(args);
    }
    if (!FORWARDED.includes(name)) {
      return toolError('this tool is not available');
    }
    if (name === 'read_release' && !this.range.releases.some(({ tag }) => tag === args.tag)) {
      return toolError(`"${String(args.tag)}" is not a release of this upgrade. Use a tag from ${LIST}.`);
    }
    const result = await this.server.callTool(name, { ...args, repo: this.range.repo }, options);
    this.record(result);
    return result;
  }

  private record(result: unknown): void {
    if (typeof result !== 'string' || isToolError(result)) {
      return;
    }
    try {
      const source = sourceTextSchema.safeParse(JSON.parse(result));
      if (source.success) {
        this.evidence.add(source.data);
      }
    } catch {
      // Not a source, such as a result cut on its way. It stays off the record, so nothing can cite it.
    }
  }

  private submit(args: Record<string, unknown>): string {
    const parsed = briefSchema.safeParse(args);
    if (!parsed.success) {
      return toolError(`the brief does not match its schema. ${z.prettifyError(parsed.error)}`);
    }
    if (!this.range.releases.some(({ tag }) => this.evidence.opened(`release:${tag}`))) {
      return toolError('no release was read yet. Read the release notes before handing in a brief.');
    }
    const findings = parsed.data.findings.map((finding) => ({ ...finding, check: this.evidence.check(finding) }));
    const failed = findings.flatMap(({ check }, index) => (
      check.ok ? [] : [`Finding ${index + 1}: ${check.reason}.`]
    ));
    if (failed.length > 0 && this.repairs < MAX_REPAIRS) {
      this.repairs += 1;
      return toolError(`the brief was not accepted. ${failed.join(' ')} Copy each passage exactly or drop the finding, `
        + 'then hand in the whole brief again.');
    }
    this.accepted = { ...parsed.data, findings };
    this.onAccepted(this.accepted);
    return 'Accepted.';
  }

  coverage(): Coverage {
    const ids = this.range.releases.map(({ tag }) => `release:${tag}`);
    return {
      releases: ids.length,
      opened: ids.filter((id) => this.evidence.opened(id)).length,
      complete: ids.filter((id) => this.evidence.complete(id)).length,
    };
  }
}
