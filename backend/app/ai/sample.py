"""A realistic sample ChatGPT transcript so the paste/upload flow can be tried end-to-end without real data."""

SAMPLE_CONVERSATION = """You said:
Hi, I just finished my interviews with the client. Let me share what they asked so you can help me with better answers. Round 1 - Technical Screening. The first question they asked me was: "What is the difference between a list and a tuple in Python?" I answered that lists are mutable and tuples are immutable, and tuples are a bit faster.

ChatGPT said:
Good start! Here's a stronger way to answer:

Lists are mutable, ordered sequences that can grow or shrink; tuples are immutable, ordered sequences. Because tuples cannot change, they are hashable (if their items are hashable), so they can be dictionary keys or set members, and CPython can store them more compactly and create them faster. Use lists for homogeneous collections that change, and tuples for fixed records such as coordinates or return values. Immutability is shallow: a tuple that contains a list can still have that list modified.

You said:
Next question: "How does FastAPI handle dependency injection, and when would you use Depends?" My answer: I said Depends lets you reuse logic like database sessions and authentication in endpoints.

ChatGPT said:
That is right but you can go deeper. FastAPI resolves dependencies declared with Depends() per request, builds a dependency graph, caches results within a request, and supports sub-dependencies, yield-based dependencies for setup and teardown (for example a database session that is always closed), and overriding dependencies in tests. Typical uses: authentication and current-user lookup, database sessions, pagination parameters, rate limiting and permission checks. It keeps endpoints thin and makes them easy to test because you can swap dependencies with app.dependency_overrides.

You said:
Then they asked me a follow-up: "What happens if two dependencies both declare the same sub-dependency?" I was not sure, I think it runs twice.

ChatGPT said:
By default FastAPI caches the dependency result per request, so the shared sub-dependency runs once. You can disable that with Depends(dep, use_cache=False).

You said:
Round 2 - Coding and System Design. They asked: "Write a function to find the first non-repeating character in a string." I answered with a dictionary count approach, O(n) time.

ChatGPT said:
Your approach is correct. Count characters with collections.Counter in one pass, then scan the string again and return the first character whose count is 1. Time is O(n), space is O(k) where k is the alphabet size. Handle the empty string and the case where every character repeats by returning None.

You said:
Next they asked: "How would you design a RAG pipeline for answering questions over 10,000 internal PDF documents?" I answered that I would chunk the documents, create embeddings, store them in a vector database and retrieve the top results for the LLM.

ChatGPT said:
That is the core loop; here is a production-grade version. Ingest: extract text, clean it, and split into semantically coherent chunks (for example 300 to 800 tokens with overlap) while keeping metadata such as document id, page and section. Index: embed chunks and store them in a vector database, with a keyword index for hybrid search. Retrieve: embed the query, run hybrid search, then re-rank with a cross-encoder. Generate: build a prompt with the top chunks, ask the LLM to answer only from the context and cite sources. Evaluate: track retrieval recall, answer faithfulness and latency, and add guardrails for out-of-scope questions.

You said:
Can you give me some practice questions on MongoDB aggregation for my next interview?

ChatGPT said:
Sure, here are some practice questions:
1. What is the difference between $match and $project in an aggregation pipeline?
2. How would you use $lookup to join two collections, and what are its performance implications?
3. When would you choose an embedded document over a reference in MongoDB?
"""


SAMPLE_DEVOPS = """You said:
I just finished a DevOps interview. Round 1 - Technical. They asked: "What is the difference between a Kubernetes Deployment and a StatefulSet?" I said Deployments are for stateless apps and StatefulSets keep stable identities.

ChatGPT said:
Correct. A Deployment manages interchangeable pods with rolling updates. A StatefulSet gives each pod a stable network identity, ordered startup and shutdown, and its own persistent volume claim, so it suits databases and brokers. Mention headless services and volumeClaimTemplates.

You said:
Next: "How would you design a zero-downtime deployment pipeline?" I said blue-green with a load balancer.

ChatGPT said:
Good. Add: automated tests and image scanning in CI, canary or rolling releases with health checks, automatic rollback on failed SLO checks, backward-compatible database migrations (expand then contract), and feature flags to decouple deploy from release.

You said:
Round 2 - Managerial. They asked: "Tell me about a production incident you handled." I described a memory leak.

ChatGPT said:
Use the STAR format: situation, task, action, result. Cover detection (alerts), mitigation (rollback), root cause, and the follow-up fix such as better dashboards and a post-mortem.
"""

SAMPLE_DATA = """You said:
Sharing my data scientist interview. Round 1 - Technical Screening. Question: "Explain the bias-variance trade-off." I said high bias underfits and high variance overfits.

ChatGPT said:
Right. Bias is error from overly simple assumptions; variance is sensitivity to training-data noise. Total error is bias squared plus variance plus irreducible noise. Reduce variance with regularisation, more data or ensembling; reduce bias with a richer model or better features.

You said:
Next: "How do you handle an imbalanced dataset for fraud detection?" I said oversampling.

ChatGPT said:
Also consider class weights, SMOTE with care, threshold tuning, and judging with precision-recall AUC rather than accuracy. Split before resampling to avoid leakage.

You said:
Round 2 - Coding. They asked: "Write a SQL query to find the second highest salary in each department."

ChatGPT said:
Use DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) in a subquery and filter rank = 2. Explain why DENSE_RANK handles ties better than ROW_NUMBER.
"""

SAMPLE_FRONTEND = """You said:
Frontend interview recap. Round 1 - Technical. They asked: "What is the difference between useEffect and useLayoutEffect in React?" I said one runs after paint.

ChatGPT said:
Yes. useEffect runs after the browser paints; useLayoutEffect runs synchronously after DOM mutations but before paint, so use it for measuring layout and avoiding flicker. Prefer useEffect by default since layout effects block painting.

You said:
Next: "How do you optimise a slow React list of 10,000 items?" I said memoization.

ChatGPT said:
Add virtualization (react-window), stable keys, React.memo with useCallback, pagination or infinite scroll, and moving expensive derived state into useMemo. Profile first with the React DevTools Profiler.

You said:
Round 2 - System Design. "Design a typeahead search component."

ChatGPT said:
Cover debouncing, request cancellation with AbortController, caching recent queries, keyboard accessibility with ARIA combobox roles, and server-side ranking.
"""

ALL_SAMPLES = [SAMPLE_CONVERSATION, SAMPLE_DEVOPS, SAMPLE_DATA, SAMPLE_FRONTEND]
