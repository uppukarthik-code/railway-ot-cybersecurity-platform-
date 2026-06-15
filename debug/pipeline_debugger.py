"""
pipeline_debugger.py

Pipeline diagnostics for Railway OT topology processing.
"""

from pprint import pprint

# ============================================================
# ROOT-LEVEL IMPORTS
# ============================================================

from classifier import classify_topology

from clustering import cluster_topology

from conduits import build_conduits

# ============================================================
# OPTIONAL FILTER
# ============================================================

try:

    from filter_topology import filter_topology

except ImportError:

    def filter_topology(topology):
        return topology


# ============================================================
# DEBUG STAGE
# ============================================================


def debug_pipeline_stage(topology: dict, stage_name: str):

    print("\n" + "=" * 60)
    print(f"PIPELINE DEBUG :: {stage_name}")
    print("=" * 60)

    nodes = topology.get("nodes", [])
    connections = topology.get("connections", [])
    conduits = topology.get("conduits", [])

    print(f"\nNODES       : {len(nodes)}")
    print(f"CONNECTIONS : {len(connections)}")
    print(f"CONDUITS    : {len(conduits)}")

    # ========================================================
    # NODE IDS
    # ========================================================

    node_ids = {n["id"] for n in nodes}

    # ========================================================
    # UNKNOWN TYPES
    # ========================================================

    unknown_nodes = []

    for n in nodes:

        if n.get("type") == "unknown":

            unknown_nodes.append(n.get("label", n["id"]))

    print(f"\nUNKNOWN TYPES : {len(unknown_nodes)}")

    for u in unknown_nodes:

        print(f"  - {u}")

    # ========================================================
    # TYPE DISTRIBUTION
    # ========================================================

    type_stats = {}

    for n in nodes:

        t = n.get("type", "unknown")

        type_stats[t] = type_stats.get(t, 0) + 1

    print("\nTYPE DISTRIBUTION")

    for k, v in sorted(type_stats.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # PURDUE DISTRIBUTION
    # ========================================================

    purdue_stats = {}

    for n in nodes:

        p = n.get("purdue_level", "Unknown")

        purdue_stats[p] = purdue_stats.get(p, 0) + 1

    print("\nPURDUE DISTRIBUTION")

    for k, v in sorted(purdue_stats.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # ZONE DISTRIBUTION
    # ========================================================

    zone_stats = {}

    for n in nodes:

        z = n.get("zone", "unknown")

        zone_stats[z] = zone_stats.get(z, 0) + 1

    print("\nZONE DISTRIBUTION")

    for k, v in sorted(zone_stats.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # ORPHAN NODES
    # ========================================================

    linked = set()

    for c in connections:

        linked.add(c["source"])
        linked.add(c["target"])

    orphan_nodes = []

    for n in nodes:

        if n["id"] not in linked:

            orphan_nodes.append(n.get("label", n["id"]))

    print(f"\nORPHAN NODES : {len(orphan_nodes)}")

    for o in orphan_nodes:

        print(f"  - {o}")

    # ========================================================
    # MALFORMED CONNECTIONS
    # ========================================================

    malformed = []

    for c in connections:

        if c["source"] not in node_ids:

            malformed.append(c)

        elif c["target"] not in node_ids:

            malformed.append(c)

    print(f"\nMALFORMED CONNECTIONS : " f"{len(malformed)}")

    for m in malformed:

        print(f"  - " f"{m.get('source')} -> " f"{m.get('target')}")

    # ========================================================
    # SAFETY LINKS
    # ========================================================

    safety_links = 0

    for c in connections:

        if c.get("safety_related"):

            safety_links += 1

    print(f"\nSAFETY LINKS : {safety_links}")

    # ========================================================
    # CROSS ZONE LINKS
    # ========================================================

    cross_zone = 0

    for c in connections:

        if c.get("cross_zone"):

            cross_zone += 1

    print(f"CROSS ZONE LINKS : {cross_zone}")

    # ========================================================
    # ENGINEERING ACCESS
    # ========================================================

    engineering_access = 0

    for c in connections:

        if c.get("engineering_access"):

            engineering_access += 1

    print(f"ENGINEERING LINKS : " f"{engineering_access}")

    print("\n")


# ============================================================
# PIPELINE
# ============================================================


def run_pipeline(
    topology: dict, with_conduits: bool = True, debug: bool = False
) -> dict:

    # ========================================================
    # RAW INPUT
    # ========================================================

    if debug:

        debug_pipeline_stage(topology, "RAW INPUT")

    # ========================================================
    # FILTER
    # ========================================================

    topology = filter_topology(topology)

    if debug:

        debug_pipeline_stage(topology, "AFTER FILTER")

    # ========================================================
    # CLASSIFIER
    # ========================================================

    topology = classify_topology(topology)

    if debug:

        debug_pipeline_stage(topology, "AFTER CLASSIFIER")

    # ========================================================
    # CLUSTERING
    # ========================================================

    topology = cluster_topology(topology)

    if debug:

        debug_pipeline_stage(topology, "AFTER CLUSTERING")

    # ========================================================
    # CONDUITS
    # ========================================================

    if with_conduits:

        topology = build_conduits(topology)

        if debug:

            debug_pipeline_stage(topology, "AFTER CONDUITS")

    return topology
