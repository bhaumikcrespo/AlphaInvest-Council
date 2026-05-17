# TradingAgents + Graphify + LLM Council Implementation Guide

## Purpose
This document is the single source of truth for implementing the extended institutional trading research platform.
It describes the target system, the decision flow, the knowledge-graph layer, the multi-model council layer, the UI, the confidence rules, freshness checks, transcript export, and all configurable behavior.

## Product Goal
Build a research-trading decision platform that:
- Uses the existing TradingAgents framework as the core pipeline
- Adds a Graphify-backed knowledge graph for memory, precedence, and freshness checks
- Adds an LLM Council pattern at each major phase for multi-model consensus
- Gives a full visual map of how each final decision was reached
- Exports a full transcript and final outcome as a PDF
- Supports BUY, OVERWEIGHT, HOLD, NO ACTION, UNDERWEIGHT, SELL
- Skips repeated evaluation when the same symbol is still fresh unless force-run is enabled
- Lets users configure models, chairman rotation, thresholds, and freshness rules from the UI

## High-Level System Shape
The system has five layers:
1. Input and freshness gate
2. Graphify precedent lookup
3. Multi-model council pipeline
4. Decision synthesis and persistence
5. UI rendering and transcript export

The current TradingAgents pipeline remains the backbone:
- Analyst Team
- Research Team
- Trader
- Risk Management Team
- Portfolio Manager

Each phase becomes a council-backed decision zone instead of a single-model output.

## Core Design Principles
- Never trust a single model for a critical trade decision
- Always inspect historical precedent before starting new work on the same symbol
- Prefer abstention over weak conviction
- Make freshness explicit and user-configurable
- Keep every intermediate model response auditable
- Preserve full decision lineage from raw data to final output
- Use a chairman synthesis step to remove model-family bias
- Rotate chairman selection to prevent hidden preference drift
- Only emit a trade signal when final combined confidence is at or above 95 percent

## Vocabulary
### Symbol
The ticker or instrument being evaluated.

### Phase
One major step in the pipeline.
Example phases:
- Fundamentals
- Market / Technical
- News
- Social Sentiment
- Bull Research
- Bear Research
- Trader
- Risk Management
- Portfolio Manager

### Council
A set of multiple models independently solving the same phase task, then reviewing each other anonymously, then producing a chairman synthesis.

### Chairman
The model chosen to synthesize the final output for a council round.
Chairman selection should rotate.

### Freshness
Whether the last Graphify-backed evaluation for the same symbol is recent enough to reuse.
Freshness depends on timestamp, source hash, and user settings.

### Precedent Confidence
Confidence derived from Graphify history and similar prior decisions.

### Agreement Score
How much the council models agree with one another on the same output.

### Combined Confidence
`(0.6 × agreement_score) + (0.4 × precedent_confidence)`

### Force Run
Bypass freshness reuse and run every phase again from scratch.

## TradingAgents Baseline to Preserve
The existing pipeline should still be recognizable conceptually:
- Four analyst inputs
- Bull vs bear research debate
- Trader synthesis
- Risk debate
- Final portfolio decision

The extension does not remove the existing structure.
It upgrades every phase into a multi-model, graph-aware, auditable system.

## New Decision Vocabulary
The final output must support:
- BUY
- OVERWEIGHT
- HOLD
- NO ACTION
- UNDERWEIGHT
- SELL

### Decision Semantics
#### BUY
Strong long conviction and suitable entry timing.

#### OVERWEIGHT
Positive thesis exists, but confidence is not strong enough for full conviction.

#### HOLD
Current position can be maintained, but no strong new entry signal exists.
This is not the same as entering a trade.

#### NO ACTION
The best action is to do nothing.
This means the current setup is not favorable enough for entry or adjustment.

#### UNDERWEIGHT
Mild bearish or risk-reducing outcome.

#### SELL
Strong exit or reversal recommendation.

## Confidence Rules
### Hard Signal Gate
The pipeline only emits a trade signal if the final confidence exceeds 95 percent.

### Combined Confidence Formula
`combined_confidence = (0.6 × agreement_score) + (0.4 × precedent_confidence)`

### Agreement Score
Derived from:
- how many models chose the same direction
- how consistent the rationale is
- how much dissent remained after peer review

### Precedent Confidence
Derived from Graphify historical matches:
- similar symbol history
- similar market regime
- similar analyst disagreement structure
- similar model performance in prior decisions

### Confidence Outcome Rules
- If combined confidence >= 95 percent, emit a final trade signal
- If decision is HOLD or NO ACTION, emit the decision plus a conviction window forecast
- If confidence is too low, return ABSTAIN or NO ACTION depending on the state of the market thesis
- If the council lacks enough support, do not force a directional output

## Freshness and Reuse Logic
This is critical for repeated symbol evaluation.

### Freshness Inputs
Freshness check should use:
- last Graphify decision timestamp
- source content hash
- last market-data pull timestamp
- symbol-specific event changes
- user-selected freshness TTL
- force-run flag

### Freshness Decision Tree
1. User submits a symbol
2. Check Graphify for latest decision node for that symbol
3. Read its timestamp and content hash
4. Compare against current input state
5. Decide one of:
   - fresh enough to reuse
   - stale, must re-run
   - force-run, always re-run

### Reuse Behavior
If fresh:
- skip full evaluation
- return prior result
- show freshness age in the UI
- expose previous transcript and decision map
- allow force run

### Re-evaluation Triggers
Even if freshness TTL has not expired, re-run if:
- source hash changed
- market regime changed materially
- major catalyst occurred
- user explicitly requested force-run

### User Control
The UI must let users configure:
- freshness TTL by asset class
- whether hash mismatch auto-triggers rerun
- whether partial phase reuse is enabled
- whether force-run is available

## Graphify Role
Graphify is the system memory and precedence engine.
It stores decisions, debates, intermediate outputs, timestamps, and relationships.
It also allows later retrieval of prior reasoning paths.

### What Graphify Must Store
- symbol nodes
- market context nodes
- analyst report nodes
- bull and bear research nodes
- trader proposal nodes
- risk review nodes
- final decision nodes
- transcript nodes
- scheduled recheck nodes
- freshness check nodes
- chairman rotation nodes
- model performance nodes
- conviction window nodes

### Graphify Metadata Requirements
Every stored node should include:
- created_at
- updated_at
- source_mtime or source timestamp
- content_hash
- graph_version
- evaluation_trigger
- phase name
- model names used
- council size
- confidence values
- whether output was reused or freshly generated

### Graphify Query Requirements
Before running a phase, query Graphify for:
- prior decisions on the same symbol
- prior similar market conditions
- prior confidence outcomes
- prior failed calls
- last evaluation timestamp
- stale vs fresh decision state

### Graphify Write Requirements
After each phase, write:
- the raw model outputs
- the chairman synthesis
- peer-review critique data
- timestamped confidence metadata
- parent/child relationships to prior nodes
- links from current decision back to prior symbol evaluations

## Council Behavior
Each phase should use an LLM Council pattern.

### Council Steps
1. Fan-out: multiple models solve the same task independently
2. Anonymous peer review: each model critiques the others without identity bias
3. Chairman synthesis: one model produces the final phase output
4. Graphify write: persist output and relationships

### Why This Is Needed
A single model can be biased, overconfident, or path-dependent.
The council pattern gives:
- diversity of reasoning
- peer correction
- lower hallucination risk
- better ensemble confidence
- auditable disagreement tracking

### Model Rotation
Chairman selection must rotate.
This prevents the same model from always acting as final synthesizer.
Rotation should be configurable:
- per phase
- per full run
- round-robin
- random with logged seed

### Model Assignment Rule
If fewer than 5 models are provided by the user:
- randomly assign from the selected pool to fill the 5 council slots
- allow repeated models in separate slots
- keep slot identity distinct
- still run independent stochastic generations
- log slot mapping for auditability

### Cross-Validation Rule
Every council member must review the others.
The system should preserve:
- original answer
- anonymous peer comments
- final chairman summary
- dissent score
- confidence score

## Phase-by-Phase Implementation Shape

### Phase 0: Evaluation Gateway
This is a pre-pipeline gate.
It decides whether the symbol should be evaluated at all.

Inputs:
- symbol
- requested date
- force-run flag
- freshness settings
- current graph state

Outputs:
- reuse prior result
- run full pipeline
- run partial pipeline
- schedule future recheck

### Phase 1: Analyst Council
Four analyst areas:
- Fundamentals
- Market / Technical
- News
- Social / Sentiment

Each one should:
- query data
- run a multi-model council
- produce a phase report
- write to Graphify
- expose click-to-open details in UI

### Phase 2: Research Council
Two opposing councils:
- Bull
- Bear

Each side should:
- produce its own council output
- critique the opposing side
- preserve debate transcript
- feed the result to the research chairman

### Phase 3: Trader Council
The trader combines analyst and research outputs into a provisional trade view.
It should:
- propose direction
- explain sizing logic
- expose risk sensitivities
- generate confidence rating
- feed the final risk and portfolio phases

### Phase 4: Risk Council
Three perspectives:
- Aggressive
- Neutral
- Conservative

Each should produce:
- risk readout
- invalidation conditions
- sizing guidance
- stop-loss or no-trade conditions

### Phase 5: Portfolio Council
This is the final gate.
It should:
- reconcile all prior outputs
- produce final signal
- compute combined confidence
- apply 95 percent threshold
- emit HOLD or NO ACTION with future conviction window when appropriate
- write the final decision to Graphify

## HOLD and NO ACTION Forecast Logic
If final output is HOLD or NO ACTION, the system must also compute:
- earliest plausible strong-conviction date
- most likely strong-conviction date
- latest plausible strong-conviction date
- expected future signal direction
- key catalysts needed
- invalidation conditions
- next scheduled review date

This forecast should be probabilistic, not absolute.
It is a planning aid, not a promise.

## UI Requirements
The UI is not just a status page.
It is the main inspection surface for the full decision graph.

### Main UI Features
- symbol search
- force-run toggle
- freshness status badge
- model selection per phase
- chairman rotation settings
- confidence threshold controls
- graph/map view of the entire pipeline
- click any model block to see full report
- transcript viewer
- PDF export button
- conviction window panel when decision is HOLD or NO ACTION
- Graphify freshness timestamp display
- reused-vs-fresh decision badge

### Map View Behavior
The map should show:
- all phases as blocks
- all models inside each phase
- arrows showing data flow
- back-connections when downstream phases influence earlier reasoning
- distinct visual treatment for chairman nodes
- visually obvious phase boundaries
- confidence intensity cues
- historical precedent injection points

### Click Interaction
Clicking a block should reveal:
- model name
- phase name
- input context
- raw response
- peer-review summary
- chairmanship status
- timestamp
- confidence
- whether this was a reused or new result
- Graphify node links

### PDF Transcript
The PDF must include:
- cover page
- symbol and date
- final outcome
- confidence scores
- full phase-by-phase transcript
- all model responses
- peer-review summary
- chairman synthesis
- Graphify freshness history
- conviction window if applicable
- final outcome summary
- timestamp and run metadata

## Data Model Reference

### SymbolEvaluation
Represents one end-to-end evaluation run.
Fields:
- id
- symbol
- requested_at
- evaluated_at
- force_run
- freshness_status
- final_decision
- final_confidence
- reused_from_graphify
- graph_node_id
- transcript_id

### PhaseEvaluation
Represents one phase output.
Fields:
- id
- evaluation_id
- phase_name
- council_size
- model_assignments
- chairman_model
- agreement_score
- precedent_confidence
- combined_confidence
- raw_outputs
- peer_reviews
- chairman_summary
- created_at

### ModelRun
Represents one model’s participation in a phase.
Fields:
- id
- phase_evaluation_id
- model_name
- slot_index
- input_context
- output_text
- confidence
- timestamp
- dissent_flag

### GraphNode
Represents a graph-backed memory node.
Fields:
- id
- type
- label
- created_at
- updated_at
- content_hash
- metadata
- parent_ids
- child_ids

### TranscriptBundle
Represents the PDF-exportable record.
Fields:
- id
- evaluation_id
- html_source
- pdf_url
- generated_at
- includes_convcition_window

## Configurable UI Settings
The settings panel should persist the following:
- minimum final confidence threshold
- agreement/precedent weighting ratio
- freshness TTL per asset class
- force-run default behavior
- partial rerun on stale input toggle
- model list per phase
- council size behavior
- chairman rotation strategy
- chairman rotation scope
- max debate rounds per phase
- auto-schedule recheck toggle
- conviction window enable toggle
- PDF export enable toggle

## Acceptance Rules
A correct implementation must satisfy:
- same symbol can be reused or force-run based on freshness
- Graphify timestamps are checked before rerun
- every phase can show all model outputs
- final decision can be clicked and inspected
- transcript can be exported to PDF
- HOLD and NO ACTION include future strong-conviction timing
- model selection is configurable per phase
- chairman rotates
- combined confidence formula is used exactly as defined
- trade output is suppressed below 95 percent

## Non-Goals
Do not:
- remove the existing TradingAgents structure
- collapse the council into a single model
- hide dissent
- treat HOLD and NO ACTION as the same thing
- ignore freshness timestamps
- hardcode model assignments without configuration
- show only the final decision without the reasoning path

## Recommended Build Order
1. Freshness gate and Graphify lookup
2. Council wrapper abstraction
3. Phase-by-phase multi-model outputs
4. Chairman rotation and confidence math
5. Decision map UI
6. Transcript export
7. HOLD / NO ACTION conviction window
8. Settings panel for user configurability
9. Graphify persistence and historical linkage

## Final Architecture Summary
The final system is a graph-aware institutional trading intelligence platform.
It combines:
- TradingAgents for the phase pipeline
- Graphify for memory, precedence, and freshness
- LLM Council for multi-model deliberation
- UI for inspection, transparency, and control
- PDF export for auditability
- Confidence gating for disciplined decision emission

The system should never be opaque.
Every decision should be explainable, timestamped, inspectable, and historically grounded.
