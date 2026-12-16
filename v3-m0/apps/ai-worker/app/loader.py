from typing import Any, Dict, List
import yaml
from .config import PLUGINS_ROOT


def load_agent_recipe(plugin_id: str, agent_profile: str) -> Dict[str, Any]:
    """
    动态装配器：按需读取指定插件的 Agent Profile YAML 与 Markdown Skills，
    改 SOP 流程只改 Markdown，无需改动 Worker 代码。
    """
    plugin_dir = PLUGINS_ROOT / plugin_id
    agents_dir = plugin_dir / "agents"
    selected_yaml = None

    if agents_dir.exists():
        for f in agents_dir.glob("*.yaml"):
            data = yaml.safe_load(f.read_text(encoding="utf-8"))
            if data and data.get("id") == agent_profile:
                selected_yaml = data
                break

    if not selected_yaml:
        return {
            "id": agent_profile,
            "name": agent_profile,
            "skills_text": "",
            "tools": [],
        }

    skills_chunks: List[str] = []
    for rel_skill in selected_yaml.get("skills", []):
        skill_path = (plugin_dir / rel_skill).resolve()
        if skill_path.exists():
            skills_chunks.append(
                f"--- SKILL: {rel_skill} ---\n{skill_path.read_text(encoding='utf-8')}"
            )

    selected_yaml["skills_text"] = "\n\n".join(skills_chunks)
    return selected_yaml
