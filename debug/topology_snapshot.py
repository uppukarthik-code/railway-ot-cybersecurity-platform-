import json
from pathlib import Path


def export_topology_snapshot(
    topology,
    filename="outputs/topology_snapshot.json",
):

    output = Path(filename)

    output.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    with open(output, "w", encoding="utf-8") as f:

        json.dump(
            topology,
            f,
            indent=2,
            ensure_ascii=False,
        )

    print(f"\nSnapshot exported: {output}")
