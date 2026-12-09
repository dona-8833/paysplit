import { useLocation } from "react-router"

/** Shows where navigation landed and the router state it carried. */
export function LocationProbe() {
  const location = useLocation()
  return (
    <div data-testid="location" data-pathname={location.pathname}>
      {JSON.stringify(location.state)}
    </div>
  )
}
