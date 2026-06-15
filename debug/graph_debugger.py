import subprocess
import csv
from pathlib import Path


def print_graph_metrics(topology):

    print("\n" + "=" * 60)
    print("GRAPH METRICS")
    print("=" * 60)

    nodes = topology.get("nodes", [])
    connections = topology.get("connections", [])
    conduits = topology.get("conduits", [])

    print(f"\nNodes       : {len(nodes)}")
    print(f"Connections : {len(connections)}")
    print(f"Conduits    : {len(conduits)}")

    # ========================================================
    # PURDUE DISTRIBUTION
    # ========================================================

    purdue_levels = {}

    for node in nodes:

        level = node.get("purdue_level", "UNKNOWN")

        purdue_levels[level] = purdue_levels.get(level, 0) + 1

    print("\nPURDUE DISTRIBUTION")

    for k, v in sorted(purdue_levels.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # TYPE DISTRIBUTION
    # ========================================================

    type_distribution = {}

    for node in nodes:

        node_type = node.get("type", "unknown")

        type_distribution[node_type] = type_distribution.get(node_type, 0) + 1

    print("\nTYPE DISTRIBUTION")

    for k, v in sorted(type_distribution.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # ZONE DISTRIBUTION
    # ========================================================

    zone_distribution = {}

    for node in nodes:

        zone = node.get("zone", "unknown")

        zone_distribution[zone] = zone_distribution.get(zone, 0) + 1

    print("\nZONE DISTRIBUTION")

    for k, v in sorted(zone_distribution.items()):

        print(f"  {k:30} {v}")

    # ========================================================
    # ORPHAN NODES
    # ========================================================

    linked_nodes = set()

    for c in connections:

        linked_nodes.add(c["source"])
        linked_nodes.add(c["target"])

    orphan_nodes = []

    for n in nodes:

        if n["id"] not in linked_nodes:

            orphan_nodes.append(n["label"])

    print(f"\nORPHAN NODES : {len(orphan_nodes)}")

    for o in orphan_nodes:

        print(f"  - {o}")

    # ========================================================
    # SAFETY CRITICAL
    # ========================================================

    safety_critical = 0

    for n in nodes:

        if n.get("safety_critical"):

            safety_critical += 1

    print(f"\nSAFETY CRITICAL NODES : {safety_critical}")

    # ========================================================
    # CROSS ZONE LINKS
    # ========================================================

    cross_zone = 0

    for c in connections:

        if c.get("cross_zone"):

            cross_zone += 1

    print(f"CROSS ZONE CONNECTIONS : {cross_zone}")


# ============================================================
# GRAPHVIZ LAYOUT DEBUGGER
# ============================================================


def debug_graphviz_layout(dot_file):

    print("\n" + "=" * 60)
    print("GRAPHVIZ LAYOUT DEBUGGER")
    print("=" * 60)

    dot_path = Path(dot_file)

    if not dot_path.exists():

        print(f"[ERROR] DOT file not found: {dot_file}")

        return

    debug_dir = dot_path.parent / "debug"

    debug_dir.mkdir(exist_ok=True)

    svg_file = debug_dir / "layout_debug.svg"

    plain_file = debug_dir / "layout_debug.plain"

    xdot_file = debug_dir / "layout_debug.xdot"

    csv_file = debug_dir / "node_coordinates.csv"

    # ========================================================
    # SVG EXPORT
    # ========================================================

    subprocess.run(
        [
            "dot",
            "-Tsvg",
            str(dot_path),
            "-o",
            str(svg_file),
        ],
        check=False,
    )

    # ========================================================
    # PLAIN EXPORT
    # ========================================================

    subprocess.run(
        [
            "dot",
            "-Tplain",
            str(dot_path),
            "-o",
            str(plain_file),
        ],
        check=False,
    )

    # ========================================================
    # XDOT EXPORT
    # ========================================================

    subprocess.run(
        [
            "dot",
            "-Txdot",
            str(dot_path),
            "-o",
            str(xdot_file),
        ],
        check=False,
    )

    print("\nGenerated Debug Files")

    print(f"  SVG   : {svg_file}")
    print(f"  PLAIN : {plain_file}")
    print(f"  XDOT  : {xdot_file}")

    # ========================================================
    # PARSE NODE COORDINATES
    # ========================================================

    if plain_file.exists():

        nodes = []

        with open(plain_file, encoding="utf-8") as f:

            for line in f:

                line = line.strip()

                if not line.startswith("node"):
                    continue

                parts = line.split()

                if len(parts) < 6:
                    continue

                nodes.append(
                    {
                        "node": parts[1],
                        "x": float(parts[2]),
                        "y": float(parts[3]),
                        "width": float(parts[4]),
                        "height": float(parts[5]),
                    }
                )

        # ====================================================
        # EXPORT CSV
        # ====================================================

        with open(csv_file, "w", newline="", encoding="utf-8") as f:

            writer = csv.DictWriter(
                f,
                fieldnames=[
                    "node",
                    "x",
                    "y",
                    "width",
                    "height",
                ],
            )

            writer.writeheader()

            for row in nodes:

                writer.writerow(row)

        print(f"\nNode Coordinates CSV: {csv_file}")

        # ====================================================
        # HORIZONTAL GROUPS
        # ====================================================

        y_groups = {}

        for n in nodes:

            y = round(n["y"], 2)

            y_groups.setdefault(y, []).append(n["node"])

        print("\nHORIZONTAL ALIGNMENT GROUPS")

        for y, group in sorted(y_groups.items()):

            if len(group) > 1:

                print(f"\nY = {y}")

                for g in group:

                    print(f"  - {g}")

    print("\nGRAPHVIZ DEBUG COMPLETE")
