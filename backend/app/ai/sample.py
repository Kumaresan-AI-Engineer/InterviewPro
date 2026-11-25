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
